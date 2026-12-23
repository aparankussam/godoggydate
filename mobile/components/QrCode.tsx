// A QR code drawn with plain views (shared/qr.ts): no network and no outside
// service, so the check-in code still shows in a park with no signal.
import { View } from 'react-native';

import { qrDarkRuns, qrMatrix } from '../../shared/qr';

const QUIET = 2; // light modules around the code, as on the web (QrSvg)

export default function QrCode({ text, size, label }: { text: string; size: number; label: string }) {
  const matrix = qrMatrix(text);
  // Whole points per module, so neighbouring rows meet with no hairline between them.
  const cell = Math.max(1, Math.floor(size / (matrix.length + QUIET * 2)));
  const side = cell * (matrix.length + QUIET * 2);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: side, height: side, alignSelf: 'center', backgroundColor: '#fff' }}>
      {qrDarkRuns(matrix).map((r) => (
        <View
          key={`${r.x}.${r.y}`}
          style={{ position: 'absolute', left: (r.x + QUIET) * cell, top: (r.y + QUIET) * cell, width: r.w * cell, height: cell, backgroundColor: '#000' }}
        />
      ))}
    </View>
  );
}
