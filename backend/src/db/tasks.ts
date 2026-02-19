import { pool } from './config';
import { Task, TaskStatus } from '../types';
import { generateFractionalIndex } from '../utils/fractionalIndexing';

export async function getAllTasks(): Promise<Task[]> {
  const result = await pool.query('SELECT * FROM tasks ORDER BY status, order_index');
  return result.rows.map(rowToTask);
}

export async function getTaskById(id: string): Promise<Task | null> {
  const result = await pool.query('SELECT * FROM tasks WHERE id = $1', [id]);
  if (result.rows.length === 0) return null;
  return rowToTask(result.rows[0]);
}

export async function createTask(
  title: string,
  description: string,
  status: TaskStatus,
  order: string,
  userId: string
): Promise<Task> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `INSERT INTO tasks (
        title, description, status, order_index, 
        last_modified_by, version, 
        title_version, description_version, status_version, order_version
      ) VALUES ($1, $2, $3, $4, $5, 1, 1, 1, 1, 1)
      RETURNING *`,
      [title, description, status, order, userId]
    );

    const task = rowToTask(result.rows[0]);

    await client.query(
      `INSERT INTO operations_log (operation_type, task_id, user_id, payload, version, client_timestamp)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ['create', task.id, userId, JSON.stringify(task), 1, Date.now()]
    );

    await client.query('COMMIT');
    return task;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function updateTask(
  id: string,
  updates: { title?: string; description?: string },
  expectedVersion: number,
  userId: string
): Promise<{ task: Task; conflict: boolean }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const currentResult = await client.query(
      'SELECT * FROM tasks WHERE id = $1 FOR UPDATE',
      [id]
    );

    if (currentResult.rows.length === 0) {
      await client.query('ROLLBACK');
      throw new Error('Task not found');
    }

    const currentTask = rowToTask(currentResult.rows[0]);
    const newVersion = currentTask.version + 1;

    // Build update with per-field versioning
    const updateFields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (updates.title !== undefined) {
      updateFields.push(`title = $${paramIndex++}`);
      updateFields.push(`title_version = title_version + 1`);
      values.push(updates.title);
    }

    if (updates.description !== undefined) {
      updateFields.push(`description = $${paramIndex++}`);
      updateFields.push(`description_version = description_version + 1`);
      values.push(updates.description);
    }

    updateFields.push(`version = $${paramIndex++}`);
    values.push(newVersion);

    updateFields.push(`last_modified_by = $${paramIndex++}`);
    values.push(userId);

    values.push(id);

    const result = await client.query(
      `UPDATE tasks SET ${updateFields.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      values
    );

    const task = rowToTask(result.rows[0]);

    await client.query(
      `INSERT INTO operations_log (operation_type, task_id, user_id, payload, version, client_timestamp)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ['update', id, userId, JSON.stringify({ ...updates, previousVersion: expectedVersion }), newVersion, Date.now()]
    );

    await client.query('COMMIT');
    return { task, conflict: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function moveTask(
  id: string,
  toStatus: TaskStatus,
  newOrder: string,
  expectedVersion: number,
  userId: string
): Promise<{ task: Task; conflict: boolean }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const currentResult = await client.query(
      'SELECT * FROM tasks WHERE id = $1 FOR UPDATE',
      [id]
    );

    if (currentResult.rows.length === 0) {
      await client.query('ROLLBACK');
      throw new Error('Task not found');
    }

    const currentTask = rowToTask(currentResult.rows[0]);
    const newVersion = currentTask.version + 1;

    const result = await client.query(
      `UPDATE tasks 
       SET status = $1, order_index = $2, version = $3, 
           status_version = status_version + 1, order_version = order_version + 1,
           last_modified_by = $4
       WHERE id = $5
       RETURNING *`,
      [toStatus, newOrder, newVersion, userId, id]
    );

    const task = rowToTask(result.rows[0]);

    await client.query(
      `INSERT INTO operations_log (operation_type, task_id, user_id, payload, version, client_timestamp)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ['move', id, userId, JSON.stringify({ toStatus, newOrder, fromStatus: currentTask.status, previousVersion: expectedVersion }), newVersion, Date.now()]
    );

    await client.query('COMMIT');
    return { task, conflict: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}


import { logToFile, logError } from '../utils/logger';

export async function deleteTask(
  id: string,
  expectedVersion: number,
  userId: string
): Promise<{ success: boolean; conflict: boolean }> {
  const client = await pool.connect();
  const logFile = 'delete_debug_log.txt';
  try {
    logToFile(logFile, 'DB: Attempting to delete task', { taskId: id, expectedVersion });

    await client.query('BEGIN');

    const currentResult = await client.query('SELECT * FROM tasks WHERE id = $1', [id]);

    if (currentResult.rows.length === 0) {
      logToFile(logFile, 'DB: Task not found in tasks table');
      await client.query('ROLLBACK');
      return { success: false, conflict: false };
    }

    const currentTask = rowToTask(currentResult.rows[0]);
    logToFile(logFile, 'DB: Found task to delete', { taskId: id, version: currentTask.version });

    // Delete related operations log first to satisfy foreign key constraints
    logToFile(logFile, 'DB: Deleting operations_log entries');
    await client.query('DELETE FROM operations_log WHERE task_id = $1', [id]);

    // Delete the task
    logToFile(logFile, 'DB: Deleting task record');
    await client.query('DELETE FROM tasks WHERE id = $1', [id]);

    // Log the deletion (with task_id = NULL since task is gone)
    // The payload still contains the ID for clients to know what was deleted
    logToFile(logFile, 'DB: Inserting deletion record into operations_log');
    await client.query(
      `INSERT INTO operations_log (operation_type, task_id, user_id, payload, version, client_timestamp)
       VALUES ($1, NULL, $2, $3, $4, $5)`,
      ['delete', userId, JSON.stringify({ id, version: expectedVersion }), currentTask.version, Date.now()]
    );

    await client.query('COMMIT');
    logToFile(logFile, 'DB: Transaction committed successfully');
    return { success: true, conflict: false };
  } catch (error) {
    logError(logFile, 'DB: Error in deleteTask', error);
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function rowToTask(row: any): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    order: row.order_index,
    version: row.version,
    title_version: row.title_version,
    description_version: row.description_version,
    status_version: row.status_version,
    order_version: row.order_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastModifiedBy: row.last_modified_by,
    lastModifiedAt: row.last_modified_at
  };
}
