export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 20000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      credentials: "include",
      signal: rest.signal ?? controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(headers || {}),
      },
    });

    if (!resp.ok) {
      let detail = `Request failed with status ${resp.status}`;
      try {
        const body = (await resp.json()) as { detail?: unknown };
        if (typeof body.detail === "string") {
          detail = body.detail;
        } else if (Array.isArray(body.detail)) {
          detail = body.detail
            .map((e: { msg?: string }) => e.msg || "Validation error")
            .join(", ");
        }
      } catch {
        // ignore JSON parse error on error response
      }
      throw new ApiError(resp.status, detail);
    }

    if (resp.status === 204) {
      return undefined as T;
    }

    return (await resp.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(408, "Request timed out. Please try again.");
    }
    throw new ApiError(
      0,
      "Unable to reach the Twiggy Genie server. Check your connection."
    );
  } finally {
    clearTimeout(timer);
  }
}
