# BugHive - Internal Team Feedback & Bug Tracking

A comprehensive internal tool for teams to capture website feedback and track bugs through a Chrome extension.

## Features

- **User Authentication**: Secure login with role-based access (Admin, Developer, Tester)
- **Project Management**: Create projects and assign team members
- **Chrome Extension**: Capture feedback with one click - captures screenshot, click position, and metadata
- **Dashboard**: View all feedback with screenshots and markers
- **Filtering**: Filter by status (Open, In Progress, Resolved, Closed) and project
- **Collaboration**: Comment on feedback, assign issues, update status
- **Issue Workflow**: Open → In Progress → Resolved → Closed

## Quick Start

### One-Command Setup (Recommended)

```bash
git clone <your-repo-url>
cd bughive
npm run setup
npm run dev
```

This will:
- Install all dependencies
- Set up environment variables
- Start both backend (http://localhost:3001) and frontend (http://localhost:5173) concurrently

### Manual Setup

#### Prerequisites
- Node.js 18+
- npm or yarn

#### Setup
```bash
# Clone the repository
git clone <your-repo-url>
cd bughive

# Set up environment
cp .env.example .env
# Edit .env with your configuration

# Install dependencies
npm run install:all

# Start development servers
npm run dev
```

### Production Deployment

#### Using Docker (Recommended)
```bash
# Build and run with Docker
docker-compose up --build
```

#### Manual Production
```bash
# Build the application
npm run build

# Start production server
npm start
```

### Chrome Extension Setup

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select the `extension` folder
4. Click the BugHive icon to log in and start capturing feedback

## Default Login

After starting the backend for the first time:
- **Email**: admin@bughive.local
- **Password**: admin123

## Tech Stack

- **Backend**: Express.js, LibSQL (SQLite/Turso), JWT authentication
- **Frontend**: React 18, Vite, React Router
- **Extension**: Chrome Manifest V3
- **Database**: LibSQL (compatible with SQLite and Turso)

## Project Structure

```
bughive/
├── backend/          # Express.js API server
│   ├── src/
│   │   ├── index.js  # Entry point
│   │   ├── db.js     # Database setup
│   │   ├── routes/   # API routes
│   │   └── middleware/
│   └── uploads/      # Screenshot storage
├── frontend/         # React application
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── context/
│   │   └── api/
│   └── index.html
├── extension/        # Chrome extension
│   ├── manifest.json
│   ├── popup.html/js
│   └── content.js
└── SPEC.md          # Full specification
```

## API Endpoints

- `POST /api/auth/login` - Login
- `GET /api/projects` - List projects
- `POST /api/projects` - Create project
- `GET /api/feedback` - List feedback (with filters)
- `POST /api/feedback` - Create feedback
- `PUT /api/feedback/:id` - Update feedback
- `POST /api/feedback/:id/comments` - Add comment
- `POST /api/upload/screenshot` - Upload screenshot

## Role-Based Access

- **Admin**: Full access to all features, user management, project management
- **Developer**: View assigned projects, update feedback status
- **Tester**: Report feedback, view projects they're assigned to
