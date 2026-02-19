/**
 * Supabase Connection Test Script
 * Run: node test-db.js
 */

require('dotenv').config();
const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
    console.error('\n❌ ERROR: DATABASE_URL not found in .env file');
    console.log('   Make sure backend/.env has: DATABASE_URL=postgresql://postgres:...');
    process.exit(1);
}

// Mask password for display
const maskedUrl = DATABASE_URL.replace(/:([^@]+)@/, ':****@');
console.log('\n🔌 Testing connection to:', maskedUrl);

const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: DATABASE_URL.includes('supabase.co') ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 10000,
});

async function testConnection() {
    let client;
    try {
        console.log('   Connecting...');
        client = await pool.connect();

        // 1. Basic connectivity
        const timeResult = await client.query('SELECT NOW() AS server_time');
        console.log('\n✅ Connection SUCCESSFUL!');
        console.log('   Server time:', timeResult.rows[0].server_time);

        // 2. Check if required tables exist
        const tableResult = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_name IN ('tasks', 'operations_log')
      ORDER BY table_name
    `);

        const foundTables = tableResult.rows.map(r => r.table_name);
        const requiredTables = ['tasks', 'operations_log'];

        console.log('\n📋 Table Check:');
        for (const table of requiredTables) {
            if (foundTables.includes(table)) {
                console.log(`   ✅ ${table} — exists`);
            } else {
                console.log(`   ❌ ${table} — MISSING (run schema.sql in Supabase SQL Editor)`);
            }
        }

        // 3. If tasks table exists, check row count
        if (foundTables.includes('tasks')) {
            const countResult = await client.query('SELECT COUNT(*) FROM tasks');
            console.log(`\n   Tasks in DB: ${countResult.rows[0].count}`);
        }

        console.log('\n🚀 You are good to go! Run: npm run dev\n');
        process.exit(0);
    } catch (err) {
        console.error('\n❌ Connection FAILED');
        if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
            console.error('   DNS resolution failed — the Supabase host could not be reached.');
            console.log('   → Check if your Supabase project is active at https://supabase.com/dashboard');
            console.log('   → Free tier projects pause after 1 week of inactivity — click "Restore"');
        } else if (err.code === '28P01') {
            console.error('   Authentication failed — wrong password in DATABASE_URL');
        } else if (err.code === 'ETIMEDOUT') {
            console.error('   Connection timed out — check your network or Supabase project status');
        } else {
            console.error('   Error:', err.message);
        }
        process.exit(1);
    } finally {
        if (client) client.release();
        await pool.end();
    }
}

testConnection();
