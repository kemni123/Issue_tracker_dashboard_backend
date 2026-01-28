const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// PostgreSQL Connection
const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

// Test DB Connection
pool.connect()
  .then(client => {
    console.log('✅ Connected to PostgreSQL database');
    client.release();
  })
  .catch(err => {
    console.error('❌ Database connection failed:', err.message);
  });

// ============== API ROUTES ==============

// Home route - Test if server is running
app.get('/', (req, res) => {
  res.json({ message: 'Issue Tracker API is running!', status: 'ok' });
});

// GET all issues
app.get('/api/issues', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT * FROM issues 
      ORDER BY created_on DESC 
      LIMIT 100
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching issues:', err.message);
    res.status(500).json({ error: 'Failed to fetch issues', details: err.message });
  }
});

// GET single issue by ID
app.get('/api/issues/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM issues WHERE id = $1', [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Issue not found' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error fetching issue:', err.message);
    res.status(500).json({ error: 'Failed to fetch issue', details: err.message });
  }
});

// GET dashboard stats
app.get('/api/stats', async (req, res) => {
  try {
    // Total count
    const totalResult = await pool.query('SELECT COUNT(*) FROM issues');
    
    // By Status
    const statusResult = await pool.query(`
      SELECT "Status" as name, COUNT(*)::int as value 
      FROM issues 
      WHERE "Status" IS NOT NULL
      GROUP BY "Status"
    `);
    
    // By Priority
    const priorityResult = await pool.query(`
      SELECT TRIM("Priority") as name, COUNT(*)::int as value 
      FROM issues 
      WHERE "Priority" IS NOT NULL
      GROUP BY TRIM("Priority")
    `);
    
    // By Issue Type
    const typeResult = await pool.query(`
      SELECT TRIM("Issue tracker") as name, COUNT(*)::int as value 
      FROM issues 
      WHERE "Issue tracker" IS NOT NULL
      GROUP BY TRIM("Issue tracker")
    `);
    
    // By State (Top 10)
    const stateResult = await pool.query(`
      SELECT "State" as name, COUNT(*)::int as value 
      FROM issues 
      WHERE "State" IS NOT NULL
      GROUP BY "State"
      ORDER BY value DESC
      LIMIT 10
    `);
    
    // Average Resolution Time
    const avgResult = await pool.query(`
      SELECT ROUND(AVG(EXTRACT(DAY FROM (closed_on - created_on)))::numeric, 1) as avg_days
      FROM issues 
      WHERE closed_on IS NOT NULL AND created_on IS NOT NULL
    `);

    res.json({
      total: parseInt(totalResult.rows[0].count),
      byStatus: statusResult.rows,
      byPriority: priorityResult.rows,
      byType: typeResult.rows,
      byState: stateResult.rows,
      avgResolutionDays: avgResult.rows[0].avg_days || '0',
    });
  } catch (err) {
    console.error('Error fetching stats:', err.message);
    res.status(500).json({ error: 'Failed to fetch stats', details: err.message });
  }
});

// GET filter issues
app.get('/api/filter', async (req, res) => {
  try {
    const { status, priority, type, state } = req.query;
    
    let query = 'SELECT * FROM issues WHERE 1=1';
    const params = [];
    let paramIndex = 0;

    if (status) {
      paramIndex++;
      query += ` AND "Status" = $${paramIndex}`;
      params.push(status);
    }
    if (priority) {
      paramIndex++;
      query += ` AND TRIM("Priority") = $${paramIndex}`;
      params.push(priority);
    }
    if (type) {
      paramIndex++;
      query += ` AND TRIM("Issue tracker") = $${paramIndex}`;
      params.push(type);
    }
    if (state) {
      paramIndex++;
      query += ` AND "State" = $${paramIndex}`;
      params.push(state);
    }

    query += ' ORDER BY created_on DESC LIMIT 100';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Error filtering issues:', err.message);
    res.status(500).json({ error: 'Failed to filter issues', details: err.message });
  }
});

// GET search issues
app.get('/api/search', async (req, res) => {
  try {
    const { q } = req.query;
    
    if (!q) {
      return res.status(400).json({ error: 'Search query (q) is required' });
    }

    const result = await pool.query(`
      SELECT * FROM issues 
      WHERE CAST(id AS TEXT) = $1
         OR subject ILIKE $2 
         OR description ILIKE $2 
         OR "State" ILIKE $2
      ORDER BY created_on DESC
      LIMIT 50
    `, [q, `%${q}%`]);
    
    res.json(result.rows);
  } catch (err) {
    console.error('Error searching issues:', err.message);
    res.status(500).json({ error: 'Failed to search issues', details: err.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log('');
  console.log('========================================');
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log('========================================');
  console.log('');
  console.log('📡 API Endpoints:');
  console.log(`   GET  http://localhost:${PORT}/api/issues      - All issues`);
  console.log(`   GET  http://localhost:${PORT}/api/issues/:id  - Single issue`);
  console.log(`   GET  http://localhost:${PORT}/api/stats       - Dashboard stats`);
  console.log(`   GET  http://localhost:${PORT}/api/filter      - Filter issues`);
  console.log(`   GET  http://localhost:${PORT}/api/search?q=   - Search issues`);
  console.log('');
});