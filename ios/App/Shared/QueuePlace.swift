import ActivityKit
import Foundation

// The customer's place in the queue on the lock screen. `ContentState` is what the app draws first
// and the server sends afterwards (src/lib/alerts.ts, liveState): the names must stay the same.
struct QueuePlace: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var headline: String
        var detail: String
        var ahead: Int
        /// When the turn is expected, in milliseconds since 1970. 0 when it is not known.
        var turnAt: Double
        /// "waiting", "next" or "turn".
        var stage: String

        var turnDate: Date? { turnAt > 0 ? Date(timeIntervalSince1970: turnAt / 1000) : nil }
    }

    var shop: String
    var number: Int
}
