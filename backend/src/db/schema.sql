-- Kanban Board Database Schema
-- Implements per-field versioning for conflict detection

DROP TABLE IF EXISTS tasks CASCADE;
DROP TABLE IF EXISTS operations_log CASCADE;

-- Tasks table with version tracking
CREATE TABLE tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(255) NOT NULL,
    description TEXT DEFAULT '',
    status VARCHAR(20) NOT NULL CHECK (status IN ('todo', 'in-progress', 'done')),
    order_index VARCHAR(50) NOT NULL,
    
    -- Global version for optimistic concurrency control
    version INTEGER NOT NULL DEFAULT 1,
    
    -- Per-field versions for granular conflict detection
    title_version INTEGER NOT NULL DEFAULT 1,
    description_version INTEGER NOT NULL DEFAULT 1,
    status_version INTEGER NOT NULL DEFAULT 1,
    order_version INTEGER NOT NULL DEFAULT 1,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_modified_by VARCHAR(100) NOT NULL,
    last_modified_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_tasks_status_order ON tasks(status, order_index);
CREATE INDEX idx_tasks_updated_at ON tasks(updated_at);

-- Operations log for audit trail and conflict analysis
CREATE TABLE operations_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operation_type VARCHAR(50) NOT NULL,
    task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,
    user_id VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    server_timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    version INTEGER NOT NULL,
    client_timestamp BIGINT NOT NULL
);

CREATE INDEX idx_operations_log_task_id ON operations_log(task_id);
CREATE INDEX idx_operations_log_timestamp ON operations_log(timestamp);
CREATE INDEX idx_operations_log_server_timestamp ON operations_log(server_timestamp);

-- Function to update timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    NEW.last_modified_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_tasks_updated_at
    BEFORE UPDATE ON tasks
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Insert sample data
INSERT INTO tasks (id, title, description, status, order_index, last_modified_by) VALUES
    ('550e8400-e29b-41d4-a716-446655440000', 'Welcome to Kanban Board', 'This is a sample task. Try dragging me!', 'todo', '0.1', 'system'),
    ('550e8400-e29b-41d4-a716-446655440001', 'Create your first task', 'Click the + button to add a new task', 'todo', '0.2', 'system'),
    ('550e8400-e29b-41d4-a716-446655440002', 'Move tasks between columns', 'Drag and drop to organize your work', 'in-progress', '0.5', 'system'),
    ('550e8400-e29b-41d4-a716-446655440003', 'Collaborate in real-time', 'Open multiple tabs to see sync in action', 'done', '0.9', 'system');
