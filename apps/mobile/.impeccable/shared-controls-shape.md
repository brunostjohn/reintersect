# Native shared control floor

Mode: Operate. The current settings and communication surfaces use the shared `Button` for actions and confirmations. Native buttons must retain a touch target of at least 44 points while labels can wrap or grow at larger text sizes. Icon buttons need the same minimum width. Preserve the existing web sizes and color variants; change only the native size rules in the shared primitive so every caller receives the same baseline.

Verification: inspect all four size variants on source, typecheck the React Native UI package and mobile app, and check focused mobile button call sites for a new fixed-height or clipping conflict. Use the next serialized simulator capture for visual confirmation; this task does not launch a device.

Final native floor: icon glyphs and badges may stay visually compact, but their owning Pressable must occupy at least 44 points within its parent bounds. List rows with secondary actions expose separate sibling accessibility targets; a tappable card must not contain reaction buttons inside its accessible main action. Keep native menu triggers intact while giving their visible trigger content the same 44-point height. This pass applies only to the audited agent history, post preview, attachment removal, decision, invite, media close, circle member, post subscription, photo permission, and composer/menu controls.
