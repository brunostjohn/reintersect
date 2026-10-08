import ExpoModulesCore

public final class ScrollEdgeEffectModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ScrollEdgeEffect")

    View(ScrollEdgeEffectView.self) {
      Prop("edge") { (view, edge: ScrollEdge?) in
        view.edge = edge
      }

      Prop("effect", ScrollEdgeEffectStyle.soft) { (view, effect: ScrollEdgeEffectStyle) in
        view.effect = effect
      }

      Prop("floating", false) { (view, floating: Bool) in
        view.floating = floating
      }
    }
  }
}
