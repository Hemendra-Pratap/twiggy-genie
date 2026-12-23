import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownMessage } from "@/components/genie/MarkdownMessage";

describe("MarkdownMessage", () => {
  it("renders headings, bold text, lists, and code without raw markdown syntax", () => {
    const md = [
      "## Recommended Kitchens",
      "",
      "Here is **Chaat Hub 1** with `R001`:",
      "* **Idli Sambar** – ₹343",
      "* **Jeera Rice** – ₹184",
    ].join("\n");

    const html = renderToStaticMarkup(<MarkdownMessage content={md} />);
    expect(html).toContain("Recommended Kitchens");
    expect(html).toContain("<strong");
    expect(html).toContain("Chaat Hub 1");
    expect(html).toContain("<code");
    expect(html).toContain("R001");
    expect(html).toContain("<ul");
    expect(html).not.toContain("##");
    expect(html).not.toContain("**");
  });

  it("handles incomplete streaming markdown safely", () => {
    const html = renderToStaticMarkup(<MarkdownMessage content="Loading **Paneer" />);
    expect(html).toContain("Loading **Paneer");
  });
});
