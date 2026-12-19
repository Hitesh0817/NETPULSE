 # NETPULSE – Real-Time Speed Tester

A full-stack real-time internet speed testing web application built with React, Vite, Express, and MongoDB. It measures network connection performance in real time with a responsive frontend and a Node.js backend.

## Features

- **Real-Time Speed Testing:** Live measurement of network speed and responsiveness.
- **Full-Stack Architecture:** React frontend powered by Vite, backed by an Express.js and Mongoose/MongoDB server.
- **Automated Testing:** Configured with Vitest for fast, reliable unit and integration tests.

## Tech Stack

- **Frontend:** React, Vite
- **Backend:** Node.js, Express.js
- **Database:** MongoDB (Mongoose)
- **Testing:** Vitest

## Prerequisites

- [Node.js](https://nodejs.org/)
- MongoDB (local or cloud instance)

## Run Locally

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/Hitesh0817/NETPULSE.git](https://github.com/Hitesh0817/NETPULSE.git)
   cd NETPULSE
2. **Install dependencies:**
     npm install
3. **Run the app:**
     npm run dev
4. **Running Tests**
     npx vitest

> [!IMPORTANT]
> **Project Structure**
> ```text
> ├── server/            # Backend server modules
> ├── src/               # Frontend source code
> ├── tests/             # Vitest test suites
> ├── server.js          # Main Express server entry point
> ├── vite.config.js     # Vite configuration
> └── vitest.config.js   # Vitest configuration
> ```
