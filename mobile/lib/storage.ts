import { File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { Image } from 'react-native';
import { stripJpegMetadata } from '../../shared/photoMetadata';
import { getFirebase } from './firebase';

// Every photo path carries a timestamp and is never overwritten, so phones and the CDN
// may keep a photo for a year instead of fetching it again.
const PHOTO_CACHE_CONTROL = 'public, max-age=31536000, immutable';

// Same size and quality as the web upload (web/lib/storage.ts).
const MAX_PHOTO_EDGE_PX = 1400;
const PHOTO_JPEG_QUALITY = 0.82;

/** A copy of the photo no bigger than 1400 px on its long edge, so a 12-megapixel shot doesn't
 *  go up whole. A photo already that small, or one that can't be resized, goes up as it is. */
async function shrinkForUpload(uri: string): Promise<string> {
  try {
    const { width, height } = await Image.getSize(uri);
    if (Math.max(width, height) <= MAX_PHOTO_EDGE_PX) return uri;
    const resized = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: width >= height ? { width: MAX_PHOTO_EDGE_PX } : { height: MAX_PHOTO_EDGE_PX } }],
      { compress: PHOTO_JPEG_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
    );
    return resized.uri;
  } catch (error) {
    console.warn('Could not shrink a photo before upload:', error);
    return uri;
  }
}

function uriToBlob(uri: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onerror = () => {
      reject(new Error('Could not load the selected photo from this device.'));
    };
    xhr.onload = () => {
      resolve(xhr.response as Blob);
    };
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send();
  });
}

/**
 * Upload a dog photo from a local device URI to Firebase Storage.
 *
 * Uses uploadBytesResumable (not uploadBytes) because React Native's Blob
 * implementation from fetch().blob() is not a true Web Blob. uploadBytesResumable
 * is the recommended approach for Expo / React Native Firebase uploads.
 *
 * Storage path: dogs/{userId}/{dogId}/photos/{timestamp}_{sanitizedFilename}
 * For Phase 1, the dog profile document id matches the signed-in user id.
 */
export async function uploadDogPhoto(
  userId: string,
  uri: string,
  fileName: string,
  mimeType = 'image/jpeg',
): Promise<string> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const small = await shrinkForUpload(uri);
  // A shrunk copy is always a JPEG; the original keeps the type it came with.
  return uploadPhotoAt(`dogs/${userId}/${userId}/photos/${Date.now()}_${safeName}`, small, small === uri ? mimeType : 'image/jpeg');
}

/** Uploads a local photo to a Storage path (storage.rules decides who may) and returns its download URL. */
export async function uploadPhotoAt(path: string, uri: string, mimeType = 'image/jpeg'): Promise<string> {
  return uploadDataAt(path, await uriToBlob(uri), mimeType);
}

/** Uploads a picked photo (a local JPEG) with its location and other metadata removed (only the
 *  orientation stays) and returns its download URL. Anything else is refused:
 *  pick with preferredAssetRepresentationMode Compatible and a quality below 1,
 *  which makes the picker hand back a JPEG even for HEIC photos. */
export async function uploadCleanJpegAt(path: string, uri: string): Promise<string> {
  const clean = stripJpegMetadata(await new File(uri).bytes());
  if (!clean) throw new Error('This photo format isn’t supported here. Please pick another photo.');
  // React Native can't make a Blob from bytes, so the clean copy goes up from a temp file.
  const tmp = new File(Paths.cache, `clean-photo-${Date.now()}.jpg`);
  tmp.write(clean);
  try {
    return await uploadPhotoAt(path, tmp.uri, 'image/jpeg');
  } finally {
    try { tmp.delete(); } catch { /* cache is cleared by the system anyway */ }
  }
}

/** Uploads a photo Blob to a Storage path (React Native can't upload raw bytes: its Blob can't be made from them) and returns its download URL. */
export function uploadDataAt(path: string, data: Blob, mimeType: string): Promise<string> {
  const { storage } = getFirebase();
  const fileRef = ref(storage, path);

  return new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(fileRef, data, { contentType: mimeType, cacheControl: PHOTO_CACHE_CONTROL });
    task.on(
      'state_changed',
      null, // no progress tracking needed for Phase 1
      (error) => {
        const serverResponse =
          typeof error === 'object' &&
          error !== null &&
          'serverResponse' in error &&
          typeof (error as { serverResponse?: unknown }).serverResponse === 'string'
            ? (error as { serverResponse: string }).serverResponse
            : '';

        reject(new Error(
          serverResponse
            ? `Photo upload failed: ${serverResponse}`
            : error instanceof Error
              ? error.message
              : 'Photo upload failed.',
        ));
      },
      () => {
        getDownloadURL(task.snapshot.ref).then(resolve, reject);
      },
    );
  });
}
