/**
 * UserPreferencesClient.js
 * Manages user_preferences persistence (with user_metadata migration/fallback)
 * and track count / storage quota queries on Supabase.
 */

export function createUserPreferencesClient({ getSupabase, getCurrentUser, fetchUserTracks }) {
    async function getUserTrackCount() {
        const client = getSupabase();
        if (!client) return 0;
        const user = await getCurrentUser();
        if (!user) return 0;

        try {
            const query = client.from('tracks').select('id', { count: 'exact', head: true });
            const res = typeof query?.eq === 'function' ? await query.eq('user_id', user.id) : await query;
            if (res && !res.error && typeof res.count === 'number') {
                return res.count;
            }
        } catch {
            // Fall back to fetchUserTracks length if count head query is unsupported
        }
        const tracks = await fetchUserTracks();
        return tracks.length;
    }

    async function getUserStorageBytes() {
        const client = getSupabase();
        if (!client) return 0;
        const user = await getCurrentUser();
        if (!user) return 0;

        const { data, error } = await client.rpc('get_user_storage_bytes');
        if (error) {
            const tracks = await fetchUserTracks();
            return tracks.reduce((acc, t) => acc + (t.file_size || 0), 0);
        }
        return Number(data) || 0;
    }

    async function updateUserPreferences(prefs) {
        const client = getSupabase();
        if (!client || !prefs || typeof prefs !== 'object') return;
        const user = await getCurrentUser();
        if (!user) return;

        const rowPayload = {
            user_id: user.id,
            updated_at: new Date().toISOString()
        };
        if (prefs.vinyl_boxes !== undefined) rowPayload.vinyl_boxes = prefs.vinyl_boxes;
        if (prefs.library_order !== undefined) rowPayload.library_order = prefs.library_order;
        if (prefs.wallpaper_url !== undefined) rowPayload.wallpaper_url = prefs.wallpaper_url;

        try {
            const table = client.from('user_preferences');
            if (table && typeof table.upsert === 'function') {
                const { data, error } = await table
                    .upsert(rowPayload, { onConflict: 'user_id' })
                    .select('vinyl_boxes, library_order, wallpaper_url')
                    .maybeSingle();
                if (!error) return data || rowPayload;
            }
        } catch {
            // Fall back to user_metadata if table is not migrated yet
        }

        const updatedMeta = { ...(user.user_metadata || {}), ...prefs };
        const { data, error } = await client.auth.updateUser({ data: updatedMeta });
        if (error) {
            console.warn('Failed to update user preferences on Supabase:', error);
        }
        return data?.user;
    }

    async function getUserPreferences() {
        const client = getSupabase();
        if (!client) return null;
        const user = await getCurrentUser();
        if (!user) return null;

        try {
            const table = client.from('user_preferences');
            if (table && typeof table.select === 'function') {
                const { data, error } = await table
                    .select('vinyl_boxes, library_order, wallpaper_url')
                    .eq('user_id', user.id)
                    .maybeSingle();
                if (!error && data) {
                    if (data.wallpaper_url == null && user.user_metadata?.wallpaper_url) {
                        const legacyWallpaper = user.user_metadata.wallpaper_url;
                        if (typeof table.upsert === 'function') {
                            try {
                                await table.upsert({
                                    user_id: user.id,
                                    wallpaper_url: legacyWallpaper,
                                    updated_at: new Date().toISOString()
                                }, { onConflict: 'user_id' });
                            } catch {
                                // Best-effort backfill
                            }
                        }
                        return { ...data, wallpaper_url: legacyWallpaper };
                    }
                    return data;
                }
                const meta = user.user_metadata;
                if (!error && !data && meta && (meta.vinyl_boxes !== undefined || meta.library_order !== undefined || meta.wallpaper_url !== undefined) && typeof table.upsert === 'function') {
                    const migrated = {
                        user_id: user.id,
                        vinyl_boxes: meta.vinyl_boxes ?? [],
                        library_order: meta.library_order ?? [],
                        wallpaper_url: meta.wallpaper_url ?? null,
                        updated_at: new Date().toISOString()
                    };
                    await table.upsert(migrated, { onConflict: 'user_id' });
                    return { vinyl_boxes: migrated.vinyl_boxes, library_order: migrated.library_order, wallpaper_url: migrated.wallpaper_url };
                }
            }
        } catch {
            // Fall back to user_metadata if table query fails
        }
        return user?.user_metadata || null;
    }

    return {
        getUserTrackCount,
        getUserStorageBytes,
        updateUserPreferences,
        getUserPreferences
    };
}
