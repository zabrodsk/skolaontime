import SwiftUI

enum Palette {
    static let brand = Color(
        uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 0.51, green: 0.72, blue: 1, alpha: 1)
                : UIColor(red: 0.1, green: 0.34, blue: 0.76, alpha: 1)
        })
    static let paper = Color(uiColor: .systemBackground)
    static let shade = Color(uiColor: .secondarySystemBackground)
    static let stroke = Color.primary.opacity(0.10)
    static let orange = Color(
        uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? .systemOrange : UIColor(red: 0.63, green: 0.27, blue: 0.05, alpha: 1)
        })
    static let red = Color(
        uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? .systemRed : UIColor(red: 0.74, green: 0.13, blue: 0.17, alpha: 1)
        })
}

struct MarkValue: View {
    let text: String
    var body: some View {
        Text(verbatim: text).font(text.count > 3 ? .body.weight(.medium) : .title3.weight(.semibold))
            .monospacedDigit().frame(minWidth: 34, minHeight: 38, alignment: .leading)
    }
}
struct Rows<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }.frame(maxWidth: .infinity, alignment: .leading)
    }
}
struct RowDivider: View {
    var inset: CGFloat = 0
    @Environment(\.displayScale) private var scale
    var body: some View {
        Rectangle().fill(Palette.stroke).frame(height: 1 / scale).padding(.leading, inset).accessibilityHidden(
            true)
    }
}
struct SectionTitle: View {
    let title: String
    var link: String?
    var action: (() -> Void)?
    init(_ title: String, link: String? = nil, action: (() -> Void)? = nil) {
        self.title = title
        self.link = link
        self.action = action
    }
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(title).font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            if let link, let action {
                Button(action: action) {
                    Text(link).font(.subheadline.weight(.medium)).frame(
                        minWidth: 44, minHeight: 44, alignment: .trailing
                    ).contentShape(Rectangle())
                }.buttonStyle(.plain).foregroundStyle(Palette.brand).accessibilityLabel(link + " · " + title)
            }
        }
    }
}
struct Empty: View {
    let title: String
    let icon: String
    var detail: String = ""
    var body: some View {
        VStack(spacing: 9) {
            Image(systemName: icon).font(.title2).foregroundStyle(Palette.brand).accessibilityHidden(true)
            Text(title).font(.headline)
            if !detail.isEmpty { Text(detail).font(.subheadline).foregroundStyle(.secondary) }
        }.multilineTextAlignment(.center).padding(25).frame(maxWidth: .infinity)
    }
}
struct Screen<Content: View>: View {
    @Environment(SchoolStore.self) private var store
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) { content }
                .frame(maxWidth: 720, alignment: .leading)
                .padding(.horizontal, 22).padding(.top, 8).padding(.bottom, 40)
                .frame(maxWidth: .infinity)
        }.background(Palette.paper)
            .refreshable { await store.refresh() }
    }
}
struct Issue: View {
    @Environment(SchoolStore.self) private var store
    let area: Area
    var body: some View {
        if let message = store.issues[area] {
            HStack(alignment: .center, spacing: 10) {
                Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Palette.orange)
                Text(area.rawValue + " · " + message).font(.footnote)
                Spacer()
                Button {
                    Task { if area == .messages { await store.loadMail() } else { await store.refresh() } }
                } label: {
                    Image(systemName: "arrow.clockwise").frame(width: 44, height: 44)
                }.accessibilityLabel("Zkusit znovu")
            }.padding(.leading, 14).padding(.trailing, 4).padding(.vertical, 4).background(
                Palette.orange.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
        }
    }
}
struct AdaptiveRow<Content: View>: View {
    @Environment(\.dynamicTypeSize) var size
    @ViewBuilder var content: Content
    var body: some View {
        let layout =
            size.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(spacing: 12))
        layout { content }
    }
}
struct Chevron: View {
    var body: some View {
        Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
            .accessibilityHidden(true)
    }
}
struct DoneButton: View {
    @Environment(\.dismiss) private var dismiss
    var body: some View { Button("Hotovo") { dismiss() } }
}
extension View {
    func rowSpacing() -> some View {
        padding(.vertical, 13).frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
    }
    func primaryButton() -> some View {
        buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large).tint(
            Color(red: 0.1, green: 0.34, blue: 0.76))
    }
}
