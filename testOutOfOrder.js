const baseUrl = "http://localhost:3000/decide";

async function sendEvent(event) {
  const response = await fetch(baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(event),
  });

  const data = await response.json();

  console.log(`SEQ ${event.seq}:`, response.status, data);

  return data;
}

const customer = {
  id: "C-113",
  segment: "SALARIED",
  age_band: "26-35",
  avg_monthly_out: 30000,
  home_geo: "Rajshahi",
  account_age_days: 1460,
  last_active_days: 1,
};

async function test() {
  const sessionId = "S-018";

  // SESSION_START must already be completed.
  // LOGIN seq 2 must already be completed.

  const seq4 = {
    session_id: sessionId,
    seq: 4,
    received_at: "2026-12-10T23:05:04+06:00",
    ts: "2026-12-10T23:05:00+06:00",
    type: "SIM_SWAP",
    customer,
  };

  const seq3 = {
    session_id: sessionId,
    seq: 3,
    received_at: "2026-12-10T23:06:10+06:00",
    ts: "2026-12-10T23:03:00+06:00",
    type: "LOGIN",
    customer,
    device_id: "D-ff02",
    geo: "Dhaka",
    success: false,
  };

  const request4 = sendEvent(seq4);

  await new Promise((resolve) => setTimeout(resolve, 100));

  const request3 = sendEvent(seq3);

  await Promise.all([request4, request3]);
}

test().catch(console.error);
