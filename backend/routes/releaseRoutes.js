const express = require('express');
const router = express.Router();
const Release = require('../models/Release');
const { auth } = require('../middleware/auth');
const authorize = require('../middleware/auth').authorize;

// Get all releases (public, with filtering)
router.get('/', auth, async (req, res) => {
  try {
    const { status, genre, type } = req.query;
    let query = 'SELECT id, title, artist_name, type, genre, status, release_date, created_at, views, likes FROM releases WHERE 1';
    const params = [];
    let paramCount = 0;

    if (status) {
      query += ` AND status = $${++paramCount}`;
      params.push(status);
    }
    if (genre) {
      query += ` AND genre = $${++paramCount}`;
      params.push(genre);
    }
    if (type) {
      query += ` AND type = $${++paramCount}`;
      params.push(type);
    }

    query += ' ORDER BY createdAt DESC';

    const result = await global.pool.query(query, params);
    res.json({ releases: result.rows });
  } catch (error) {
    console.error('Error fetching releases:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

// Get single release (public)
router.get('/:id', auth, async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT id, title, artist_name, type, genre, status, release_date, description, file_url, cover_url, views, likes, created_at FROM releases WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Release not found.' });
    }

    res.json({ release: result.rows[0] });
  } catch (error) {
    console.error('Error fetching release:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

// Update release status (for moderation)
router.patch('/:id/status', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR'), async (req, res) => {
  try {
    const { status, comment } = req.body;
    const validStatuses = ['Draft', 'Pending', 'In Review', 'Approved', 'Rejected', 'Delivered'];

    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid status.' });
    }

    const result = await global.pool.query(
      'UPDATE releases SET status = $1, moderator_comment = $2, updatedAt = NOW() WHERE id = $3 RETURNING *',
      [status, comment || null, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Release not found.' });
    }

    res.json({ message: 'Release status updated', release: result.rows[0] });
  } catch (error) {
    console.error('Error updating release status:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;