import WidgetKit
import SwiftUI

// ATMOSPHERE ULTIMATE — Native iOS WidgetKit Extension (Xcode + App Group Target)
// Reads live meteorological snapshot synced by AtmosphereViewController via group.com.atmosphere.ultimate

struct AtmosphereSnapshot: Codable {
    var locationName: String
    var radar: String
    var temp: String
    var condition: String
    var wind: String
    var alertsCount: Int
    var aqi: String
    var updatedAt: String
}

struct AtmosphereEntry: TimelineEntry {
    let date: Date
    let snapshot: AtmosphereSnapshot
}

struct AtmosphereProvider: TimelineProvider {
    private let suiteName = "group.com.atmosphere.ultimate"

    private func loadSnapshot() -> AtmosphereSnapshot {
        if let defaults = UserDefaults(suiteName: suiteName),
           let raw = defaults.string(forKey: "widgetTimelineJson"),
           let data = raw.data(using: .utf8),
           let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let snapDict = root["liveSnapshot"],
           let snapData = try? JSONSerialization.data(withJSONObject: snapDict),
           let decoded = try? JSONDecoder().decode(AtmosphereSnapshot.self, from: snapData) {
            return decoded
        }
        return AtmosphereSnapshot(
            locationName: "Flat Rock, MI",
            radar: "KDTX",
            temp: "--°F",
            condition: "Open App to Sync",
            wind: "-- mph",
            alertsCount: 0,
            aqi: "--",
            updatedAt: ""
        )
    }

    func placeholder(in context: Context) -> AtmosphereEntry {
        AtmosphereEntry(date: Date(), snapshot: loadSnapshot())
    }

    func getSnapshot(in context: Context, completion: @escaping (AtmosphereEntry) -> Void) {
        completion(AtmosphereEntry(date: Date(), snapshot: loadSnapshot()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AtmosphereEntry>) -> Void) {
        let entry = AtmosphereEntry(date: Date(), snapshot: loadSnapshot())
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 15, to: Date()) ?? Date().addingTimeInterval(900)
        completion(Timeline(entries: [entry], policy: .after(nextUpdate)))
    }
}

struct AtmosphereWidgetEntryView: View {
    var entry: AtmosphereProvider.Entry
    @Environment(\.widgetFamily) var family

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(red: 0.05, green: 0.09, blue: 0.16), Color(red: 0.02, green: 0.04, blue: 0.08)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(entry.snapshot.locationName)
                        .font(.caption2.bold())
                        .foregroundColor(Color(red: 0.22, green: 0.74, blue: 0.97))
                    Spacer()
                    Text(entry.snapshot.radar)
                        .font(.caption2.monospaced())
                        .foregroundColor(.secondary)
                }
                Text(entry.snapshot.temp)
                    .font(.system(size: family == .systemSmall ? 26 : 30, weight: .heavy, design: .monospaced))
                    .foregroundColor(.white)
                Text(entry.snapshot.condition)
                    .font(.caption)
                    .foregroundColor(.white.opacity(0.88))
                    .lineLimit(1)
                Spacer()
                HStack {
                    Text("Wind \(entry.snapshot.wind)")
                        .font(.caption2.monospaced())
                        .foregroundColor(.gray)
                    Spacer()
                    if entry.snapshot.alertsCount > 0 {
                        Text("\(entry.snapshot.alertsCount) NWS ALERT")
                            .font(.caption2.bold())
                            .foregroundColor(.red)
                    }
                }
            }
            .padding(12)
        }
    }
}

@main
struct AtmosphereWidget: Widget {
    let kind: String = "AtmosphereWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AtmosphereProvider()) { entry in
            AtmosphereWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("ATMOSPHERE Workstation")
        .description("Live NWS surface telemetry, KDTX radar watch, and active severe warning count.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
