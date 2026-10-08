import ExpoModulesCore
import UIKit

enum ScrollEdge: String, Enumerable {
  case top
  case bottom

  var rectEdge: UIRectEdge {
    self == .top ? .top : .bottom
  }
}

enum ScrollEdgeEffectStyle: String, Enumerable {
  case soft
  case hard
  case hidden
}

final class ScrollEdgeEffectView: ExpoView {
  var edge: ScrollEdge? {
    didSet { attach() }
  }

  var effect = ScrollEdgeEffectStyle.soft {
    didSet { attach() }
  }

  var floating = false {
    didSet { updateFloatingMarker() }
  }

  private var interaction: UIInteraction?
  private var floatingMarker: UILabel?
  private weak var target: UIScrollView?
  private weak var registeredContentScrollView: UIScrollView?
  private var targetWatch: Timer?
  private var keyboardObservers: [NSObjectProtocol] = []

  deinit {
    targetWatch?.invalidate()
    keyboardObservers.forEach(NotificationCenter.default.removeObserver)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    targetWatch?.invalidate()
    targetWatch = nil
    keyboardObservers.forEach(NotificationCenter.default.removeObserver)
    keyboardObservers = []

    guard window != nil else {
      return
    }

    keyboardObservers = [UIResponder.keyboardDidShowNotification, UIResponder.keyboardDidHideNotification]
      .map { name in
        NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) {
          [weak self] _ in
          MainActor.assumeIsolated {
            self?.reattachInteraction()
          }
        }
      }
    attach()
    targetWatch = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated {
        guard let self, self.target?.window == nil else {
          return
        }
        self.attach()
      }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    attach()
  }

  override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    insertSubview(childComponentView, at: index)
    if let floatingMarker {
      bringSubviewToFront(floatingMarker)
    }
  }

  override func unmountChildComponentView(_ childComponentView: UIView, index: Int) {
    childComponentView.removeFromSuperview()
  }

  private func updateFloatingMarker() {
    guard floating else {
      floatingMarker?.removeFromSuperview()
      floatingMarker = nil
      return
    }
    guard floatingMarker == nil else {
      return
    }

    let marker = UILabel(frame: bounds)
    marker.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    marker.text = "."
    marker.textColor = .clear
    marker.isAccessibilityElement = false
    addSubview(marker)
    floatingMarker = marker
  }

  private func attach() {
    guard #available(iOS 26.0, *), let edge, window != nil, let scrollView = nearestScrollView()
    else {
      return
    }

    target = scrollView
    let ownEffect = edge == .top ? scrollView.topEdgeEffect : scrollView.bottomEdgeEffect
    let otherEffect = edge == .top ? scrollView.bottomEdgeEffect : scrollView.topEdgeEffect
    let ownStyle: UIScrollEdgeEffect.Style = effect == .hard ? .hard : .soft
    if ownEffect.style != ownStyle {
      ownEffect.style = ownStyle
    }
    if otherEffect.style == .automatic {
      otherEffect.style = .soft
    }

    let hidden = effect == .hidden
    if ownEffect.isHidden != hidden {
      ownEffect.isHidden = hidden
    }

    if edge == .top, registeredContentScrollView !== scrollView,
      let screen = owningScreenController()
    {
      screen.setContentScrollView(scrollView, for: .top)
      registeredContentScrollView = scrollView
    }

    guard !subviews.isEmpty else {
      return
    }

    let container =
      interaction as? UIScrollEdgeElementContainerInteraction
      ?? UIScrollEdgeElementContainerInteraction()
    if interaction == nil {
      addInteraction(container)
      interaction = container
    }
    if container.scrollView !== scrollView {
      container.scrollView = scrollView
    }
    container.edge = edge.rectEdge
  }

  private func reattachInteraction() {
    guard let container = interaction else {
      return
    }
    removeInteraction(container)
    addInteraction(container)
  }

  private func nearestScrollView() -> UIScrollView? {
    var branch: UIView = self
    while let parent = branch.superview {
      let candidates = parent.subviews
        .filter { $0 !== branch }
        .flatMap(Self.outermostScrollViews)
      if let largest = candidates.max(by: { Self.area($0) < Self.area($1) }) {
        return largest
      }
      if parent.next is UIViewController {
        return nil
      }
      branch = parent
    }
    return nil
  }

  private func owningScreenController() -> UIViewController? {
    var responder: UIResponder? = self
    while let current = responder {
      if let controller = current as? UIViewController, controller.parent is UINavigationController {
        return controller
      }
      responder = current.next
    }
    return nil
  }

  private static func outermostScrollViews(in view: UIView) -> [UIScrollView] {
    if let scrollView = view as? UIScrollView, !(view is UITextView), area(scrollView) > 0 {
      return [scrollView]
    }
    return view.subviews.flatMap(outermostScrollViews)
  }

  private static func area(_ view: UIView) -> CGFloat {
    view.bounds.width * view.bounds.height
  }
}
