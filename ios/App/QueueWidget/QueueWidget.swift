import ActivityKit
import SwiftUI
import WidgetKit

@main
struct QueueWidgets: WidgetBundle {
    var body: some Widget { QueuePlaceActivity() }
}

private struct TurnTime: View {
    let state: QueuePlace.ContentState
    var body: some View {
        if state.stage == "turn" {
            Text("Now").fontWeight(.bold)
        } else if let at = state.turnDate {
            Text(at, style: .time).fontWeight(.bold)
        } else {
            Text("Soon").fontWeight(.bold)
        }
    }
}

struct QueuePlaceActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: QueuePlace.self) { context in
            PlaceCard(shop: context.attributes.shop, number: context.attributes.number, state: context.state, stale: context.isStale)
                .activityBackgroundTint(cardInk)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { TicketNumber(n: context.attributes.number, stage: context.state.stage) }
                DynamicIslandExpandedRegion(.trailing) { TurnTime(state: context.state).font(.title3) }
                DynamicIslandExpandedRegion(.center) { Text(context.state.headline).font(.headline) }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        Text("\(context.state.detail) · \(context.attributes.shop)").font(.subheadline).lineLimit(1)
                        if let trip = context.state.trip, !trip.isEmpty { Text(trip).font(.caption).lineLimit(1) }
                        PlaceBar(step: context.state.step ?? 1)
                    }
                }
            } compactLeading: {
                Text("\(context.attributes.number)").fontWeight(.heavy).foregroundStyle(cardRed)
            } compactTrailing: {
                TurnTime(state: context.state)
            } minimal: {
                Text("\(context.attributes.number)").fontWeight(.heavy).foregroundStyle(cardRed)
            }
            .keylineTint(cardRed)
        }
    }
}
