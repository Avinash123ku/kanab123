import { v4 as uuidv4 } from 'uuid';
import { User } from '../types';

const STORAGE_KEY = 'kanban_user_identity';

const ADJECTIVES = ['Happy', 'Creative', 'Bright', 'Swift', 'Clever', 'Kind', 'Bold', 'Calm'];
const ANIMALS = ['Panda', 'Tiger', 'Eagle', 'Dolphin', 'Fox', 'Wolf', 'Bear', 'Owl'];
const COLORS = ['#EF4444', '#F97316', '#F59E0B', '#84CC16', '#10B981', '#06B6D4', '#3B82F6', '#8B5CF6', '#EC4899', '#F43F5E'];

export function generateUser(): User {
    const id = uuidv4();
    const name = `${ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)]} ${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}`;
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];

    return {
        id,
        name,
        color,
        cursor: null,
        editingTaskId: null
    };
}

export function getStoredUser(): User {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
        try {
            return JSON.parse(stored);
        } catch (e) {
            console.error('Failed to parse stored user', e);
        }
    }

    const newUser = generateUser();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newUser));
    return newUser;
}
