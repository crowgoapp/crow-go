import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
        },
    });
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    if (req.method !== 'POST') {
        return jsonResponse({ error: 'method not allowed' }, 405);
    }

    try {
        const authHeader = req.headers.get('Authorization') || '';
        const callerClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
            global: { headers: { Authorization: authHeader } },
        });

        const { data: isAdmin, error: adminCheckError } = await callerClient.rpc('is_admin');
        if (adminCheckError || !isAdmin) {
            return jsonResponse({ error: 'not allowed' }, 403);
        }

        const { data: { user: callerUser } } = await callerClient.auth.getUser();
        if (!callerUser) {
            return jsonResponse({ error: 'not allowed' }, 403);
        }

        const { waseet_id, new_pin } = await req.json();
        if (!waseet_id || !/^[0-9]{6}$/.test(String(new_pin))) {
            return jsonResponse({ error: 'invalid input: new_pin must be 6 digits' }, 400);
        }

        const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
        const { error: updateError } = await admin.auth.admin.updateUserById(waseet_id, {
            password: `${new_pin}_crow_salt`,
        });
        if (updateError) {
            return jsonResponse({ error: updateError.message }, 400);
        }

        await admin.from('pin_reset_audit').insert({ waseet_id, reset_by: callerUser.id });

        return jsonResponse({ ok: true }, 200);
    } catch (e) {
        return jsonResponse({ error: String(e) }, 500);
    }
});
