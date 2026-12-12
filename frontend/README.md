# 🚀 Zoom Workplace Clone

### A Modern Video Conferencing & Online Meeting Platform

A full-stack video conferencing web application inspired by Zoom Workplace. This project provides a platform for creating and managing meetings, joining meetings through unique meeting links, and supporting real-time communication.

Built with **Next.js, React, TypeScript and Python**, the application follows a modular frontend and backend architecture.

---

## 🌟 Project Overview

The Zoom Workplace Clone is designed to provide a simple and user-friendly online meeting experience. It combines a modern web interface with a Python backend to handle meeting-related operations and real-time signaling.

The project demonstrates full-stack web development concepts, frontend and backend integration, API development, and real-time communication.

## ✨ Key Features

- **Meeting Creation:** Create instant online meetings.
- **Meeting Scheduling:** Schedule meetings for later.
- **Join Meetings:** Join meetings using a meeting ID or meeting link.
- **Meeting Management:** View, edit and delete scheduled meetings.
- **Meeting Room:** Dedicated interface for joining and participating in meetings.
- **Real-Time Signaling:** WebSocket-based signaling support.
- **Responsive Interface:** Modern web interface built with Next.js.
- **Modular Architecture:** Separate frontend and backend for better organization and maintainability.

## 🛠️ Technology Stack

| Area | Technologies |
|---|---|
| Frontend | Next.js, React |
| Programming Language | TypeScript, Python |
| Styling | CSS |
| Backend | Python |
| Real-Time Communication | WebSockets |
| Package Management | npm, pip |
| Version Control | Git & GitHub |

## 📁 Project Structure

```text
zoom-workplace-clone/
│
├── backend/
│   ├── app/
│   │   ├── routers/
│   │   │   ├── meetings.py
│   │   │   └── signaling.py
│   │   ├── services/
│   │   │   └── meetings.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   └── seed.py
│   ├── tests/
│   ├── requirements.txt
│   └── pytest.ini
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── join/
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   └── lib/
│   │       └── config.ts
│   ├── package.json
│   ├── package-lock.json
│   └── next.config.ts
│
└── README.md
```

## ⚙️ Installation & Setup

### Prerequisites

Make sure the following tools are installed:

- Node.js and npm
- Python 3
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/Muditajindal/zoom-workplace-clone.git
cd zoom-workplace-clone
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The frontend will be available at:

http://localhost:3000

### 3. Backend Setup

Open a new terminal from the main project directory.

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment on Windows:

```powershell
.venv\Scripts\Activate.ps1
```

Install the required dependencies:

```bash
pip install -r requirements.txt
```

Start the backend development server:

```bash
uvicorn app.main:app --reload
```

*Note: Configure the frontend API URL and backend environment settings according to the project's configuration before running both services.*

## 🧪 Testing

The backend includes test files for checking API and signaling functionality.

Run the backend tests using:

```bash
pytest
```

## 🎯 Project Objectives

- Develop a full-stack video conferencing application.
- Understand frontend and backend integration.
- Implement meeting creation and management functionality.
- Explore real-time communication using WebSockets.
- Build a modular and maintainable application architecture.
- Gain practical experience with modern web development technologies.

## 🔮 Future Enhancements

- Improved video and audio communication.
- Enhanced screen-sharing experience.
- Participant management and meeting controls.
- Meeting recording functionality.
- User authentication and profile management.
- Improved mobile responsiveness.

## 👩‍💻 Author

**Mudita Jindal**

GitHub: [@Muditajindal](https://github.com/Muditajindal)

## 🔗 Project Repository

[Zoom Workplace Clone – GitHub](https://github.com/Muditajindal/zoom-workplace-clone)

---

⭐ **If you find this project interesting, feel free to explore the repository!**

