import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { SimpleMarkdown } from "./brief-preview";

describe("SimpleMarkdown (brief-preview internal renderer)", () => {
  it("escapes raw HTML in paragraph lines", () => {
    const { container } = render(
      <SimpleMarkdown content={`A line with <script>alert('x')</script> embedded`} />,
    );
    expect(container.innerHTML).not.toContain("<script>alert");
    expect(container.innerHTML).toContain("&lt;script&gt;");
  });

  it("escapes raw HTML in bullet items", () => {
    const { container } = render(<SimpleMarkdown content={`- <img src=x onerror=alert(1)>`} />);
    expect(container.innerHTML).not.toMatch(/<img[^>]*onerror=/i);
    expect(container.innerHTML).toContain("&lt;img");
  });

  it("still renders **bold** even when the line contains escaped HTML", () => {
    const { container } = render(<SimpleMarkdown content={`**hello** <b>raw</b>`} />);
    expect(container.querySelector("strong")?.textContent).toBe("hello");
    expect(container.innerHTML).toContain("&lt;b&gt;raw&lt;/b&gt;");
  });

  it("escapes HTML inside headings (# / ## / ###)", () => {
    const { container } = render(
      <SimpleMarkdown content={`## <iframe src=javascript:alert(1)>`} />,
    );
    expect(container.innerHTML).not.toContain("<iframe");
    expect(container.innerHTML).toContain("&lt;iframe");
  });
});
