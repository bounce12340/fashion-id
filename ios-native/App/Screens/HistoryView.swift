import FashionIDCore
import SwiftUI

struct HistoryView: View {
    @Environment(AppModel.self) private var app
    @State private var entries: [TryOnHistoryEntry]?
    @State private var hasFailed = false

    var body: some View {
        let t = app.strings
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(t(.historySubtitle, ["max": TryOnHistoryEntry.maxCount])).foregroundStyle(.mutedText)
                if hasFailed {
                    ProblemText(t[.historyLoadFailed])
                    Button(t[.commonRetry]) { Task { await load() } }
                } else if entries?.isEmpty == true {
                    ContentUnavailableView(t[.historyEmpty], systemImage: "photo.stack")
                }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 16) {
                    ForEach(entries ?? []) { entry in
                        NavigationLink(value: Route.result(entry)) {
                            VStack(alignment: .leading, spacing: 6) {
                                LocalImage(source: .file(app.store.historyImageURL(entry)), maxPixel: 600)
                                    .aspectRatio(3 / 4, contentMode: .fit)
                                    .clipShape(.rect(cornerRadius: 12))
                                Text(entry.createdAt, format: .dateTime.year().month().day().hour().minute())
                                    .font(.footnote)
                                    .foregroundStyle(.mutedText)
                            }
                        }
                        .buttonStyle(.pressable)
                        .accessibilityElement(children: .combine)
                        .accessibilityAddTraits(.isButton)
                    }
                }
            }
            .padding(20)
        }
        .background(.ivory)
        .navigationTitle(t[.historyLabel])
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { Task { await load() } }
    }

    private func load() async {
        do {
            entries = try await app.store.history()
            hasFailed = false
        } catch {
            hasFailed = true
        }
    }
}

struct HistoryEntryView: View {
    let entry: TryOnHistoryEntry

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var isDeleting = false
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        ScrollView { TryOnResultView(outcome: TryOnOutcome(entry)).padding(20) }
            .background(.ivory)
            .navigationTitle(t[.tryonResult])
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                Button(t[.commonDelete], systemImage: "trash", role: .destructive) { isDeleting = true }
            }
            .alert(t[.historyDeleteTitle], isPresented: $isDeleting) {
                Button(t[.commonDelete], role: .destructive) { Task { await delete() } }
                Button(t[.commonCancel], role: .cancel) {}
            } message: {
                Text(t[.historyDeleteMsg])
            }
            .notice($problem, close: t[.commonClose])
    }

    private func delete() async {
        do {
            try await app.store.deleteFromHistory(entry)
            await app.tryOn.dropDeletedResult()
            dismiss()
        } catch {
            problem = app.strings[.commonError]
        }
    }
}
