import type { SSEEvent, SSEEventType } from "@/types/api";

/**
 * Stateful incremental SSE parser that handles partial network chunks,
 * multiple events per chunk, and CRLF or LF line endings.
 */
export class SSEParser {
  private buffer = "";

  feed(chunk: string): SSEEvent[] {
    this.buffer += chunk.replace(/\r\n/g, "\n");
    const events: SSEEvent[] = [];

    let boundary = this.buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const rawBlock = this.buffer.slice(0, boundary).trim();
      this.buffer = this.buffer.slice(boundary + 2);
      if (rawBlock) {
        const parsed = this.parseBlock(rawBlock);
        if (parsed) events.push(parsed);
      }
      boundary = this.buffer.indexOf("\n\n");
    }

    return events;
  }

  flush(): SSEEvent[] {
    const remaining = this.buffer.trim();
    this.buffer = "";
    if (!remaining) return [];
    const parsed = this.parseBlock(remaining);
    return parsed ? [parsed] : [];
  }

  private parseBlock(block: string): SSEEvent | null {
    let eventName: SSEEventType = "message_delta";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim() as SSEEventType;
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return null;
    const rawData = dataLines.join("\n");
    try {
      return {
        event: eventName,
        data: JSON.parse(rawData) as Record<string, unknown>,
      };
    } catch {
      return { event: eventName, data: { text: rawData } };
    }
  }
}
