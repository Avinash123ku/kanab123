#!/bin/bash

echo "🚀 Kanban Board Setup Script"
echo "=============================="
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${YELLOW}This script will help you set up the Kanban Board locally.${NC}"
echo ""

# Check Node.js
echo "📋 Checking prerequisites..."
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed. Please install Node.js 18+ first.${NC}"
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo -e "${RED}❌ Node.js version is too old. Please upgrade to 18+.${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Node.js $(node -v) found${NC}"

# Check npm
if ! command -v npm &> /dev/null; then
    echo -e "${RED}❌ npm is not installed.${NC}"
    exit 1
fi
echo -e "${GREEN}✅ npm found${NC}"
echo ""

# Setup Backend
echo "🔧 Setting up Backend..."
cd backend

echo "Installing backend dependencies..."
npm install

if [ ! -f .env ]; then
    echo "Creating .env file from template..."
    cp .env.example .env
    echo -e "${YELLOW}⚠️  Please edit backend/.env and add your Supabase DATABASE_URL${NC}"
    echo "   Get it from: https://supabase.com/dashboard → Your Project → Settings → Database"
    echo ""
fi

cd ..

# Setup Frontend
echo "🔧 Setting up Frontend..."
cd frontend

echo "Installing frontend dependencies..."
npm install

if [ ! -f .env ]; then
    echo "Creating .env file from template..."
    cp .env.example .env
fi

cd ..

echo ""
echo "=============================="
echo -e "${GREEN}✅ Setup complete!${NC}"
echo ""
echo "📋 Next steps:"
echo ""
echo "1. Set up Supabase:"
echo "   - Go to https://supabase.com and create a project"
echo "   - Copy the Database Connection String from Settings → Database"
echo ""
echo "2. Configure Backend:"
echo "   - Edit backend/.env"
echo "   - Add: DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[REF].supabase.co:5432/postgres"
echo ""
echo "3. Initialize Database:"
echo "   - Go to Supabase Dashboard → SQL Editor"
echo "   - Copy and run the SQL from backend/src/db/schema.sql"
echo ""
echo "4. Start the servers:"
echo ""
echo "   Terminal 1 (Backend):"
echo "   cd backend && npm run dev"
echo ""
echo "   Terminal 2 (Frontend):"
echo "   cd frontend && npm run dev"
echo ""
echo "5. Open http://localhost:5173 in your browser!"
echo ""
