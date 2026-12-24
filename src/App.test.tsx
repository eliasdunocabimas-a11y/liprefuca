import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));

import { App } from './App';
import { AdminDashboard } from './components/AdminDashboard';
import type { League, UserProfile } from './types/database';

const sampleLeague: League = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Liga Premier de Fútbol de Cabimas',
  short_name: 'LIPRE FUCA',
  slug: 'lipre-fuca',
  rif: 'J-00040340906',
  country: 'Venezuela',
  city: 'Cabimas - Zulia',
  logo_url: null,
  primary_color: '#C8102E',
  secondary_color: '#FFFFFF',
  is_active: true,
  created_at: '2026-12-15T00:00:00Z',
};

describe('Módulo 1 — Pruebas de interfaz base y permisos', () => {
  it('muestra el Portal Público sin requerir inicio de sesión', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'LIPRE FUCA' })).toBeInTheDocument();
    expect(screen.getByText(/Portal Público \(Aficionados — sin registro\)/i)).toBeInTheDocument();
  });

  it('muestra el formulario de inicio de sesión para usuarios autenticados', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Acceso Usuarios' }));
    expect(screen.getByRole('heading', { name: /Iniciar sesión/i })).toBeInTheDocument();
  });

  it('habilita pestañas de gestión para Super Admin y permite navegar entre ellas', () => {
    const superProfile: UserProfile = {
      id: '22222222-2222-2222-2222-222222222222',
      full_name: 'Directivo Super Admin',
      email: 'directiva@liprefuca.test',
      phone: null,
      is_platform_super_admin: true,
    };

    render(
      <AdminDashboard
        profile={superProfile}
        userEmail={superProfile.email ?? undefined}
        leagues={[sampleLeague]}
        selectedLeagueId={sampleLeague.id}
        onSelectLeague={vi.fn()}
        hasPermission={() => true}
        getRoleNameForLeague={() => 'Super Admin de Plataforma'}
        onUpdated={vi.fn(async () => {})}
        onSignOut={vi.fn(async () => {})}
      />
    );

    expect(screen.getByText('Super Admin de Plataforma')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ligas y Logo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Usuarios, Perfiles y Permisos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Estructura Deportiva' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Equipos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jugadores y Carnets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Torneos y Calendario' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Arbitraje y Actas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disciplina y Multas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Traspasos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Posiciones y Estadísticas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reportes PDF / Excel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Videos y Piezas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Patrocinadores y Publicidad' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Auditoría' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Videos y Piezas' }));
    expect(screen.getByText(/Cargar Video \/ Jugada Destacada/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Patrocinadores y Publicidad' }));
    expect(screen.getByText(/Administración Exclusiva LIPRE FUCA/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reportes PDF / Excel' }));
    expect(screen.getByText(/Catálogo Oficial de Reportes PDF y Excel/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Arbitraje y Actas' }));
    expect(screen.getByText(/Partidos Asignados, Actas y Resultados Aprobados/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Disciplina y Multas' }));
    expect(screen.getByText(/Disciplina, Tarjetas, Multas y Habilitación/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Traspasos' }));
    expect(screen.getByText(/Traspasos, Solvencia y Cierre de Anexos/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Posiciones y Estadísticas' }));
    expect(screen.getByText(/Tabla de Posiciones y Estadísticas/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Equipos' }));
    expect(screen.getByText(/Registrar equipo manualmente/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Jugadores y Carnets' }));
    expect(screen.getByText(/Registrar jugador manualmente/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Torneos y Calendario' }));
    expect(screen.getByRole('heading', { name: /Crear Torneo/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Usuarios, Perfiles y Permisos' }));
    expect(screen.getByText(/Perfiles configurables de la liga/i)).toBeInTheDocument();
    expect(screen.getByText(/Crear cuenta de acceso y asignar perfil/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Estructura Deportiva' }));
    expect(screen.getByText(/Categorías y Divisiones configurables/i)).toBeInTheDocument();
  });

  it('oculta pestañas administrativas cuando el usuario no tiene permisos asignados', () => {
    const playerProfile: UserProfile = {
      id: '33333333-3333-3333-3333-333333333333',
      full_name: 'Jugador Prueba',
      email: 'jugador@liprefuca.test',
      phone: null,
      is_platform_super_admin: false,
    };

    render(
      <AdminDashboard
        profile={playerProfile}
        userEmail={playerProfile.email ?? undefined}
        leagues={[sampleLeague]}
        selectedLeagueId={sampleLeague.id}
        onSelectLeague={vi.fn()}
        hasPermission={() => false}
        getRoleNameForLeague={() => 'Jugador'}
        onUpdated={vi.fn(async () => {})}
        onSignOut={vi.fn(async () => {})}
      />
    );

    expect(screen.queryByRole('button', { name: 'Ligas y Logo' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Usuarios, Perfiles y Permisos' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mi Portal (Jugador)' })).toBeInTheDocument();
  });

  it('muestra el mensaje base cuando no tiene perfil asignado ni permisos', () => {
    const guestProfile: UserProfile = {
      id: '44444444-4444-4444-4444-444444444444',
      full_name: 'Sin Perfil',
      email: 'sinperfil@liprefuca.test',
      phone: null,
      is_platform_super_admin: false,
    };

    render(
      <AdminDashboard
        profile={guestProfile}
        userEmail={guestProfile.email ?? undefined}
        leagues={[sampleLeague]}
        selectedLeagueId={sampleLeague.id}
        onSelectLeague={vi.fn()}
        hasPermission={() => false}
        getRoleNameForLeague={() => null}
        onUpdated={vi.fn(async () => {})}
        onSignOut={vi.fn(async () => {})}
      />
    );

    expect(screen.getByText(/Panel de Usuario/i)).toBeInTheDocument();
  });
});
