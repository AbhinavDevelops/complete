import { NextResponse } from 'next/server';

const COOKIE_NAME = 'friend_access';
const COOKIE_VALUE = 'granted';
const expectedAccessCode = process.env.FRIEND_ACCESS_CODE?.trim();

export async function GET(req: Request) {
    const cookieHeader = req.headers.get('cookie') || '';
    const authorized = cookieHeader.includes(`${COOKIE_NAME}=${COOKIE_VALUE}`);
    return NextResponse.json({ authorized });
}

export async function POST(req: Request) {
    try {
        const { accessCode } = await req.json();

        if (!expectedAccessCode) {
            return NextResponse.json({ error: 'Server access code is not configured.' }, { status: 500 });
        }

        if (!accessCode || String(accessCode).trim() !== expectedAccessCode) {
            return NextResponse.json({ error: 'Invalid access code.' }, { status: 401 });
        }

        const response = NextResponse.json({ authorized: true });
        response.cookies.set({
            name: COOKIE_NAME,
            value: COOKIE_VALUE,
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: 60 * 60 * 24 * 30,
        });

        return response;
    } catch {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
}
