import "@reintersect/tailwind-config/styles.css";
import { mount } from "svelte";

const mermaidRoot = document.querySelector("#mermaid-root");
const toastRoot = document.querySelector("#toast-root");

if (!(mermaidRoot && toastRoot)) {
  throw new Error("Toast layout fixture roots are missing");
}

const order = new URLSearchParams(window.location.search).get("order");

if (order === "mermaid-first") {
  const { default: MermaidLayout } = await import("./MermaidLayout.svelte");
  const { default: ToastLayoutToaster } = await import("./ToastLayoutToaster.svelte");

  mount(MermaidLayout, { target: mermaidRoot });
  mount(ToastLayoutToaster, { target: toastRoot });
} else {
  const { default: ToastLayoutToaster } = await import("./ToastLayoutToaster.svelte");
  const { default: MermaidLayout } = await import("./MermaidLayout.svelte");

  mount(ToastLayoutToaster, { target: toastRoot });
  mount(MermaidLayout, { target: mermaidRoot });
}
