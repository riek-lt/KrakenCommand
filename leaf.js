async function sendPostLeaf({ hue, sat, brightness = 100, on = true, effect }) {
  const ip = process.env.NANOLEAFIP;
  const token = process.env.NANOLEAFAUTH;

  if (!ip || !token) {
    throw new Error("Missing NANOLEAFIP or NANOLEAFAUTH environment variables.");
  }

  if (effect) {
    const url = `http://${ip}:16021/api/v1/${token}/effects`;
    const response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ select: effect }),
    });

    if (!response.ok && response.status !== 204) {
      const text = await response.text();
      throw new Error(`Nanoleaf API error (${response.status}): ${text}`);
    }
    return;
  }

  const url = `http://${ip}:16021/api/v1/${token}/state`;
  const payload = on === false
    ? { on: { value: false } }
    : {
        on: { value: true },
        hue: { value: Math.round(hue) },
        sat: { value: Math.round(sat) },
        brightness: { value: Math.round(brightness) },
      };

  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok && response.status !== 204) {
    const text = await response.text();
    throw new Error(`Nanoleaf API error (${response.status}): ${text}`);
  }
}

module.exports = { sendPostLeaf };