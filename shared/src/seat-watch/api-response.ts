export async function readSeatWatchResponse(response: Response) {
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    if (response.status === 508 || /INFINITE_LOOP_DETECTED|Infinite loop detected/i.test(text))
      throw new Error("Seat Watch is temporarily unavailable because its backend forwarding is misconfigured. Please try again after the service is updated.");
    throw new Error("The Seat Watch backend is temporarily unavailable. Please try again shortly.");
  }
  if (!response.ok || data?.error)
    throw new Error(typeof data?.error === "string" ? data.error : "Unable to load Seat Watch. Please try again.");
  return data;
}
