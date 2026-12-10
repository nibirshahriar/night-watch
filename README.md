# 🌙 Night Watch – AI-Powered Fraud Detection API

**BYTE CITY AI Hackathon | RUET CSE Fest 2K27**

Night Watch is an intelligent, rule-based fraud detection API designed to identify suspicious financial transactions, prevent account takeover attempts, and protect users from fraudulent activities.

The system processes financial events in real time, evaluates configurable fraud detection rules, and generates decisions such as APPROVE, HOLD, or DECLINE.

---

## 🚀 Live Deployment

| Resource | Link |
|---|---|
| Live API | https://night-watch-d9i3.onrender.com |
| Health Check | https://night-watch-d9i3.onrender.com/health |
| Decision API | https://night-watch-d9i3.onrender.com/decide |
| GitHub Repository | https://github.com/nibirshahriar/night-watch |

**Health Check Response:**

```json
{
  "status": "ok"
}
```

---

## 🎯 Key Features

- **Real-Time Fraud Detection:** Evaluates financial events and detects suspicious activities.
- **Rule-Based Decision Engine:** Supports configurable fraud detection rules.
- **Account Takeover Detection:** Identifies suspicious SIM swap and new payee combinations.
- **Automatic Account Freeze:** Generates account freeze actions when serious fraud is detected.
- **Transaction Protection:** Declines suspicious transactions before money is transferred.
- **Session Management:** Processes events using session IDs and sequential event numbers.
- **Event Processing:** Handles financial events such as transfers, login attempts, and SIM swaps.
- **Explainable Decisions:** Provides matched rules, reason codes, facts, and explanations.

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| TypeScript | Type-safe development |
| Express.js | REST API framework |
| Zod | Data validation |
| Render | Cloud deployment |
| Postman | API testing |
| Git & GitHub | Version control |

---

## 📡 API Endpoints

### 1. Health Check

Checks whether the API is running.

**Endpoint:**

```http
GET /health
```

**Live URL:**

https://night-watch-d9i3.onrender.com/health

**Successful Response:**

```json
{
  "status": "ok"
}
```

### 2. Fraud Decision API

Processes financial events and evaluates fraud detection rules.

**Endpoint:**

```http
POST /decide
```

**Live URL:**

https://night-watch-d9i3.onrender.com/decide

**Headers:**

```http
Content-Type: application/json
```

---

## 🧪 Example Fraud Detection Test

The following example demonstrates an account takeover scenario.

**Scenario:**
- A customer's SIM was swapped recently.
- The customer is transferring money to a new payee.
- The transaction amount is 50,000 Taka.
- The system identifies the transaction as suspicious.

**Sample Request:**

```json
{
  "session_id": "S-100",
  "seq": 3,
  "type": "TRANSFER",
  "ts": "2026-12-10T22:10:00+06:00",
  "received_at": "2026-12-10T22:10:00+06:00",
  "customer": {
    "id": "C-113",
    "segment": "SALARIED",
    "age_band": "26-35",
    "avg_monthly_out": 30000,
    "home_geo": "Rajshahi",
    "account_age_days": 1460,
    "last_active_days": 1
  },
  "account_id": "A-113",
  "rail": "NPSB",
  "device_id": "D-ff02",
  "geo": "Dhaka",
  "counterparty": {
    "account_id": "X-771",
    "bank": "Eastern Bank",
    "name": "Rakib Traders",
    "first_seen": null
  },
  "amount": 50000,
  "memo": "investment bonus"
}
```

**Expected Decision:**

```json
{
  "decision": "DECLINE",
  "reason_codes": [
    "ACCOUNT_TAKEOVER"
  ],
  "matched_rules": [
    "R-ATO-02"
  ],
  "actions": [
    {
      "type": "FREEZE",
      "account_id": "A-113"
    }
  ],
  "balance_after": 80000,
  "facts": {
    "f.mins_since_sim_swap": 5,
    "counterparty.is_new": true,
    "f.out_count_10m": 0
  },
  "explanation": "DECLINE by R-ATO-02 (ACCOUNT_TAKEOVER)"
}
```

*Note: The response above illustrates the successful live test scenario. Additional response fields may depend on the event and system state.*

---

## ⚙️ Installation & Local Setup

### Prerequisites

- Node.js
- npm
- Git

### Step 1: Clone the Repository

```bash
git clone https://github.com/nibirshahriar/night-watch.git
```

### Step 2: Navigate to Project

```bash
cd night-watch
```

### Step 3: Install Dependencies

```bash
npm install
```

### Step 4: Run in Development Mode

```bash
npm run dev
```

### Step 5: Build the Project

```bash
npm run build
```

### Step 6: Start the Server

```bash
npm start
```

The local server runs on the configured port, defaulting to port 3000.

---

## 📮 Testing with Postman

You can test the deployed API using Postman.

1. Open Postman.
2. Create a new HTTP request.
3. Select `GET` and test the health endpoint.
4. Create another request and select `POST`.
5. Enter the `/decide` endpoint URL.
6. Select **Body → raw → JSON**.
7. Paste a valid event JSON.
8. Click **Send**.
9. Check the decision and response fields.

**Postman Request URL:**

```text
https://night-watch-d9i3.onrender.com/decide
```

---

## 🔍 Example Decision Outcomes

| Decision | Description |
|---|---|
| APPROVE | Transaction is approved |
| HOLD | Transaction is held for review |
| DECLINE | Transaction is declined |

Possible fraud reason codes include:

- `ACCOUNT_TAKEOVER`
- `NONE`

---

## ☁️ Deployment

The API is deployed using Render.

**Deployment Configuration:**

| Setting | Value |
|---|---|
| Runtime | Node.js |
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |
| Hosting | Render |

**Live Deployment:**  
https://night-watch-d9i3.onrender.com

*Note: Render Free services may sleep after inactivity.*

---

## 👨‍💻 Project Information

**Project Name:** Night Watch  
**Event:** BYTE CITY AI Hackathon  
**Festival:** RUET CSE Fest 2K27  
**Project Type:** Backend API / Fraud Detection System

---

## 📜 License

This project was developed for the BYTE CITY AI Hackathon at RUET CSE Fest 2K27.

---

**Night Watch – Detect. Decide. Protect. 🌙**