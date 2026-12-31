import ActivityKit
import Foundation
import SwiftUI

// The customer's place in the queue on the lock screen. `ContentState` is what the app draws first
// and the server sends afterwards (src/lib/alerts.ts, liveState): the names must stay the same.
struct QueuePlace: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var headline: String
        var detail: String
        var ahead: Int
        /// When the turn is expected, in milliseconds since 1970. 0 when it is not known.
        var turnAt: Double
        /// When to set off, the same way. 0 when it is not known, or the time has come.
        var leaveAt: Double?
        /// How many parts of the bar are reached: 1 in the queue, 2 setting off, 3 in the shop.
        var step: Int?
        /// The distance and the time by car and on foot, or empty.
        var trip: String?
        /// "waiting", "go", "next" or "turn".
        var stage: String

        var turnDate: Date? { turnAt > 0 ? Date(timeIntervalSince1970: turnAt / 1000) : nil }
    }

    var shop: String
    var number: Int
}

let cardRed = Color(red: 215 / 255, green: 38 / 255, blue: 61 / 255)
let cardInk = Color(red: 17 / 255, green: 18 / 255, blue: 20 / 255)

// The ticket number, on red when there is something to do now.
struct TicketNumber: View {
    let n: Int
    let stage: String
    var body: some View {
        Text("\(n)")
            .font(.system(.title, design: .rounded).weight(.heavy))
            .monospacedDigit()
            .minimumScaleFactor(0.6)
            .lineLimit(1)
            .foregroundStyle(stage == "waiting" ? cardInk : .white)
            .frame(width: 54, height: 54)
            .background(stage == "waiting" ? Color.white : cardRed, in: RoundedRectangle(cornerRadius: 10))
            .accessibilityLabel("Ticket number \(n)")
    }
}

// Three parts: in the queue, setting off, in the shop.
struct PlaceBar: View {
    let step: Int
    var body: some View {
        HStack(spacing: 6) {
            ForEach(1...3, id: \.self) { part in
                Capsule().fill(part <= step ? cardRed : Color.white.opacity(0.28)).frame(height: 5)
            }
        }
        .accessibilityElement()
        .accessibilityLabel(["In the queue", "Time to set off", "In the shop"][max(0, min(2, step - 1))])
    }
}

// The card on the lock screen.
struct PlaceCard: View {
    let shop: String
    let number: Int
    let state: QueuePlace.ContentState
    let stale: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                TicketNumber(n: number, stage: state.stage)
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.headline).font(.headline)
                    Text(state.detail).font(.subheadline).foregroundStyle(.white.opacity(0.85)).minimumScaleFactor(0.8)
                    Text(stale ? "Open ChairQueue for the latest" : shop).font(.caption).foregroundStyle(.white.opacity(0.65))
                }
                .lineLimit(1)
                Spacer(minLength: 4)
                VStack(alignment: .trailing, spacing: 2) {
                    if state.stage == "turn" {
                        Text("Now").font(.title3.weight(.bold))
                    } else if let at = state.turnDate {
                        Text("Your turn").font(.caption).foregroundStyle(.white.opacity(0.65))
                        Text(at, style: .time).font(.title3.weight(.bold))
                        // The phone counts down by itself, so this is right between messages.
                        if at > .now, !stale {
                            Text(timerInterval: Date.now...at, countsDown: true)
                                .font(.caption).monospacedDigit().foregroundStyle(.white.opacity(0.85))
                                .multilineTextAlignment(.trailing).frame(width: 60, alignment: .trailing)
                        }
                    } else {
                        Text("Your turn").font(.caption).foregroundStyle(.white.opacity(0.65))
                        Text("Soon").font(.title3.weight(.bold))
                    }
                }
                .fixedSize(horizontal: true, vertical: false)
            }
            if let trip = state.trip, !trip.isEmpty {
                Text(trip).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
            }
            PlaceBar(step: state.step ?? 1)
        }
        .foregroundStyle(.white)
        .padding(16)
    }
}
