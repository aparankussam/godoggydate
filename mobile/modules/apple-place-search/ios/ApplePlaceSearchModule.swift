import ExpoModulesCore
import MapKit

public class ApplePlaceSearchModule: Module {
  private let searcher = PlaceSearcher()

  public func definition() -> ModuleDefinition {
    Name("ApplePlaceSearch")

    // MKLocalSearchCompleter must be used on the main thread.
    AsyncFunction("suggest") { (query: String, near: String, promise: Promise) in
      self.searcher.suggest(query: query, near: near, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("resolve") { (token: String, promise: Promise) in
      self.searcher.resolve(token: token, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("lookup") { (placeId: String, promise: Promise) in
      self.searcher.lookup(placeId: placeId, promise: promise)
    }.runOnQueue(.main)
  }
}

private let searchFailed = "ERR_PLACE_SEARCH"

/// One suggest call in flight. A newer call finishes it with an empty list.
private final class PendingSuggest: NSObject, MKLocalSearchCompleterDelegate {
  private var completer: MKLocalSearchCompleter?
  private var promise: Promise?
  private let toRows: ([MKLocalSearchCompletion]) -> [[String: String]]

  init(promise: Promise, toRows: @escaping ([MKLocalSearchCompletion]) -> [[String: String]]) {
    self.promise = promise
    self.toRows = toRows
  }

  var isDone: Bool { promise == nil }

  func start(query: String, region: MKCoordinateRegion?) {
    let completer = MKLocalSearchCompleter()
    completer.delegate = self
    // Listings only: bare addresses and "search for..." rows are never offered.
    completer.resultTypes = .pointOfInterest
    if let region = region { completer.region = region }
    completer.queryFragment = query
    self.completer = completer
  }

  func finish(_ results: [MKLocalSearchCompletion]) {
    promise?.resolve(toRows(results))
    close()
  }

  func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {
    finish(completer.results)
  }

  func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: Error) {
    if (error as? MKError)?.code == .placemarkNotFound {
      finish([])
    } else {
      promise?.reject(searchFailed, error.localizedDescription)
      close()
    }
  }

  private func close() {
    promise = nil
    completer?.cancel()
    completer = nil
  }
}

/// All access is on the main queue.
private final class PlaceSearcher {
  private var pending: PendingSuggest?
  private var completions: [String: MKLocalSearchCompletion] = [:]
  private var regions: [String: MKCoordinateRegion] = [:]

  func suggest(query: String, near: String, promise: Promise) {
    pending?.finish([])
    let request = PendingSuggest(promise: promise) { [weak self] in self?.remember($0) ?? [] }
    pending = request

    let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
    if text.isEmpty {
      request.finish([])
      return
    }
    region(for: near.trimmingCharacters(in: .whitespacesAndNewlines)) { region in
      if !request.isDone { request.start(query: text, region: region) }
    }
  }

  func resolve(token: String, promise: Promise) {
    guard let completion = completions[token] else {
      promise.reject("ERR_PLACE_TOKEN", "That suggestion has expired. Search again.")
      return
    }
    let search = MKLocalSearch(request: MKLocalSearch.Request(completion: completion))
    search.start { response, error in
      _ = search // keeps the search alive until it answers
      guard let item = response?.mapItems.first else {
        if let error = error, (error as? MKError)?.code != .placemarkNotFound {
          promise.reject(searchFailed, error.localizedDescription)
        } else {
          promise.reject("ERR_PLACE_NOT_FOUND", "Apple Maps has no details for that place.")
        }
        return
      }
      let coordinate = item.placemark.coordinate
      var place: [String: Any] = [
        "name": item.name ?? completion.title,
        "address": item.placemark.title ?? completion.subtitle,
        "lat": coordinate.latitude,
        "lng": coordinate.longitude,
        // A hint for the screen only; the server decides what counts as a business.
        "isBusiness": item.pointOfInterestCategory != nil || item.phoneNumber != nil || item.url != nil,
      ]
      if #available(iOS 18.0, *), let id = item.identifier {
        place["placeId"] = id.rawValue
      }
      promise.resolve(place)
    }
  }

  /// The listing behind a Place ID, or null when Apple has none. Nothing is kept.
  func lookup(placeId: String, promise: Promise) {
    guard #available(iOS 18.0, *) else {
      promise.reject("ERR_PLACE_LOOKUP_UNSUPPORTED", "Looking up a place needs iOS 18.")
      return
    }
    guard let id = MKMapItem.Identifier(rawValue: placeId) else {
      promise.resolve(nil)
      return
    }
    let request = MKMapItemRequest(mapItemIdentifier: id)
    request.getMapItem { item, error in
      _ = request // keeps the request alive until it answers
      guard let item = item else {
        if let error = error, (error as? MKError)?.code != .placemarkNotFound {
          promise.reject(searchFailed, error.localizedDescription)
        } else {
          promise.resolve(nil)
        }
        return
      }
      let coordinate = item.placemark.coordinate
      promise.resolve([
        "name": item.name ?? "",
        "address": item.placemark.title ?? "",
        "lat": coordinate.latitude,
        "lng": coordinate.longitude,
      ] as [String: Any])
    }
  }

  private func remember(_ results: [MKLocalSearchCompletion]) -> [[String: String]] {
    // Earlier tokens stay valid while the member is still looking at an older list.
    if completions.count > 200 { completions.removeAll() }
    return results.map { completion in
      let token = UUID().uuidString
      completions[token] = completion
      return ["title": completion.title, "subtitle": completion.subtitle, "token": token]
    }
  }

  /// Turns "City, ST" into a search bias. Without one, MapKit uses its own default.
  private func region(for near: String, then: @escaping (MKCoordinateRegion?) -> Void) {
    if near.isEmpty {
      then(nil)
      return
    }
    if let known = regions[near] {
      then(known)
      return
    }
    let request = MKLocalSearch.Request()
    request.naturalLanguageQuery = near
    let search = MKLocalSearch(request: request)
    search.start { [weak self] response, _ in
      _ = search
      guard let center = response?.mapItems.first?.placemark.coordinate else {
        then(nil)
        return
      }
      let region = MKCoordinateRegion(center: center, latitudinalMeters: 50_000, longitudinalMeters: 50_000)
      self?.regions[near] = region
      then(region)
    }
  }
}
