import fs from 'fs';
import path from 'path';

// Ensure logs directory exists
const logsDir = path.join(process.cwd(), 'logs');
if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
}

export function logToFile(filename: string, message: string, data?: any): void {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] ${message} ${data ? JSON.stringify(data, null, 2) : ''}\n`;
    const filePath = path.join(logsDir, filename);

    fs.appendFile(filePath, logEntry, (err) => {
        if (err) {
            console.error('Failed to write to log file:', err);
        }
    });

    // Also log to console for immediate feedback
    console.log(`[LOG] ${message}`, data || '');
}

export function logError(filename: string, message: string, error: any): void {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] ERROR: ${message}\n${error}\n${error?.stack || ''}\n`;
    const filePath = path.join(logsDir, filename);

    fs.appendFile(filePath, logEntry, (err) => {
        if (err) {
            console.error('Failed to write error to log file:', err);
        }
    });

    console.error(`[ERROR] ${message}`, error);
}
