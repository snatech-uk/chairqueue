import ActivityKit
import SwiftUI
import WidgetKit

@main
struct QueueWidgets: WidgetBundle {
    var body: some Widget { QueuePlaceActivity() }
}

private let red = Color(red: 215 / 255, green: 38 / 255, blue: 61 / 255)
private let ink = Color(red: 17 / 255, green: 18 / 255, blue: 20 / 255)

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

// The ticket number, on red when it is this customer's turn.
private struct Number: View {
    let n: Int
    let stage: String
    var body: some View {
        Text("\(n)")
            .font(.system(.title, design: .rounded).weight(.heavy))
            .monospacedDigit()
            .minimumScaleFactor(0.6)
            .lineLimit(1)
            .foregroundStyle(stage == "waiting" ? ink : .white)
            .frame(width: 58, height: 58)
            .background(stage == "waiting" ? Color.white : red, in: RoundedRectangle(cornerRadius: 10))
            .accessibilityLabel("Ticket number \(n)")
    }
}

struct QueuePlaceActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: QueuePlace.self) { context in
            HStack(spacing: 14) {
                Number(n: context.attributes.number, stage: context.state.stage)
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.state.headline).font(.headline)
                    Text(context.state.detail).font(.subheadline).foregroundStyle(.white.opacity(0.8))
                    Text(context.isStale ? "Open ChairQueue for the latest" : context.attributes.shop)
                        .font(.caption).foregroundStyle(.white.opacity(0.65))
                }
                .lineLimit(1)
                Spacer(minLength: 4)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(context.state.stage == "turn" ? "Your turn" : "Around").font(.caption).foregroundStyle(.white.opacity(0.65))
                    TurnTime(state: context.state).font(.title3)
                }
            }
            .foregroundStyle(.white)
            .padding(16)
            .activityBackgroundTint(ink)
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Number(n: context.attributes.number, stage: context.state.stage) }
                DynamicIslandExpandedRegion(.trailing) { TurnTime(state: context.state).font(.title3) }
                DynamicIslandExpandedRegion(.center) { Text(context.state.headline).font(.headline) }
                DynamicIslandExpandedRegion(.bottom) { Text("\(context.state.detail) · \(context.attributes.shop)").font(.subheadline).lineLimit(1) }
            } compactLeading: {
                Text("\(context.attributes.number)").fontWeight(.heavy).foregroundStyle(red)
            } compactTrailing: {
                TurnTime(state: context.state)
            } minimal: {
                Text("\(context.attributes.number)").fontWeight(.heavy).foregroundStyle(red)
            }
            .keylineTint(red)
        }
    }
}
