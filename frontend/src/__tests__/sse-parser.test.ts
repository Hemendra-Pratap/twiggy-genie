import { describe, expect, it } from "vitest";
import { SSEParser } from "@/lib/sse-parser";

describe("SSEParser", () => {
  it("parses partial chunks and multiple events in one chunk", () => {
    const parser = new SSEParser();

    const first = parser.feed('event: message_start\ndata: {"conversation_id":"c1"}\n');
    expect(first).toHaveLength(0);

    const second = parser.feed(
      '\nevent: tool_call\ndata: {"tool":"search_restaurants"}\n\nevent: message_complete\ndata: {"text":"Done"}\n\n'
    );
    expect(second).toHaveLength(3);
    expect(second[0]).toEqual({
      event: "message_start",
      data: { conversation_id: "c1" },
    });
    expect(second[1]).toEqual({
      event: "tool_call",
      data: { tool: "search_restaurants" },
    });
    expect(second[2]).toEqual({
      event: "message_complete",
      data: { text: "Done" },
    });
  });
});
