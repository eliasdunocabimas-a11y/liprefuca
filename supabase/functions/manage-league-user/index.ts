import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ManageUserPayload {
  leagueId: string;
  roleId: string;
  fullName: string;
  email: string;
  phone?: string;
  password?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Falta cabecera de autorización." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user: caller },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !caller) {
      return new Response(JSON.stringify({ error: "Sesión inválida o expirada." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = (await req.json()) as ManageUserPayload;
    const leagueId = body.leagueId?.trim();
    const roleId = body.roleId?.trim();
    const fullName = body.fullName?.trim();
    const email = body.email?.trim().toLowerCase();
    const phone = body.phone?.trim() || null;
    const password = body.password?.trim() || "";

    if (!leagueId || !roleId || !fullName || !email) {
      return new Response(
        JSON.stringify({ error: "leagueId, roleId, fullName y email son obligatorios." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (password && password.length < 6) {
      return new Response(
        JSON.stringify({ error: "La contraseña inicial debe tener al menos 6 caracteres." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Verificar autorización: Super Admin de plataforma o miembro activo con permiso members.manage
    const { data: callerProfile } = await adminClient
      .from("user_profiles")
      .select("is_platform_super_admin")
      .eq("id", caller.id)
      .maybeSingle();

    let authorized = Boolean(callerProfile?.is_platform_super_admin);

    if (!authorized) {
      const { data: memberPerms } = await adminClient
        .from("league_members")
        .select("status, roles(is_active, role_permissions(permissions(code)))")
        .eq("league_id", leagueId)
        .eq("user_id", caller.id)
        .eq("status", "active")
        .maybeSingle();

      const roleObj = memberPerms?.roles as
        | { is_active?: boolean; role_permissions?: Array<{ permissions?: { code?: string } }> }
        | null
        | undefined;
      const codes =
        roleObj?.is_active && roleObj.role_permissions
          ? roleObj.role_permissions.map((rp) => rp.permissions?.code).filter(Boolean)
          : [];
      authorized = codes.includes("members.manage");
    }

    if (!authorized) {
      return new Response(
        JSON.stringify({ error: "No tienes permiso para crear o asignar usuarios en esta liga." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validar que el perfil pertenezca a la misma liga
    const { data: roleRow } = await adminClient
      .from("roles")
      .select("id, league_id, name")
      .eq("id", roleId)
      .maybeSingle();

    if (!roleRow || roleRow.league_id !== leagueId) {
      return new Response(
        JSON.stringify({ error: "El perfil seleccionado no pertenece a la liga." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Buscar si ya existe en user_profiles
    const { data: existingProfile } = await adminClient
      .from("user_profiles")
      .select("id")
      .ilike("email", email)
      .maybeSingle();

    let targetUserId = existingProfile?.id ?? null;
    let actionLabel = "assign_existing_user";

    if (!targetUserId) {
      if (password) {
        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName },
        });
        if (createErr || !created.user) {
          return new Response(
            JSON.stringify({ error: createErr?.message ?? "No se pudo crear el usuario." }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        targetUserId = created.user.id;
        actionLabel = "create_user_with_password";
      } else {
        const { data: invited, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(
          email,
          { data: { full_name: fullName } }
        );
        if (inviteErr || !invited.user) {
          return new Response(
            JSON.stringify({ error: inviteErr?.message ?? "No se pudo invitar al usuario." }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        targetUserId = invited.user.id;
        actionLabel = "invite_user_by_email";
      }
    }

    await adminClient.from("user_profiles").upsert(
      {
        id: targetUserId,
        full_name: fullName,
        email,
        phone,
      },
      { onConflict: "id" }
    );

    const { error: memberErr } = await adminClient.from("league_members").upsert(
      {
        league_id: leagueId,
        user_id: targetUserId,
        role_id: roleId,
        status: "active",
        assigned_by: caller.id,
      },
      { onConflict: "league_id,user_id" }
    );

    if (memberErr) {
      return new Response(JSON.stringify({ error: memberErr.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await adminClient.from("audit_logs").insert({
      league_id: leagueId,
      actor_user_id: caller.id,
      entity_type: "league_member",
      entity_id: targetUserId,
      action: actionLabel,
      new_data: { email, full_name: fullName, role_name: roleRow.name },
    });

    return new Response(
      JSON.stringify({
        success: true,
        userId: targetUserId,
        action: actionLabel,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Error interno." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
