# Night Watch API

A rule-based transaction monitoring API developed for the BYTE CITY AI Hackathon at RUET CSE Fest 2K27.

## Project Overview

Night Watch is a backend API that processes financial events, evaluates configurable English-language fraud detection rules, and returns transaction decisions.

## Features

- REST API built with Node.js and Express.
- TypeScript implementation.
- Event validation using Zod.
- English rule compilation.
- Nested condition evaluation (`all`, `any`, `not`).
- Transaction decisions: APPROVE, HOLD, DECLINE.
- Account freezing for suspicious activity.
- Session-based event processing.
- Duplicate and sequence handling.
- Account balance and transaction tracking.

## Tech Stack

- Node.js
- TypeScript
- Express.js
- Zod

## Installation

Clone the repository:

```bash
git clone YOUR_REPOSITORY_URL
cd night-watch
```

Install dependencies:

```bash
npm install
```

## Run the Project

Development mode:

```bash
npm run dev
```

Build:

```bash
npm run build
```

Production mode:

```bash
npm start
```

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/decide` | Process financial events and return decisions |

## Example Decisions

- APPROVE: Transaction is allowed.
- HOLD: Transaction is held for analyst review.
- DECLINE: Transaction is rejected.
- ACCOUNT_FROZEN: Further outgoing transactions are blocked for a frozen account.

## Testing

API requests can be tested using Postman.

## Project Status

Implemented and tested with sample hackathon scenarios.

## Author

Developed for BYTE CITY AI Hackathon — RUET CSE Fest 2K27.
