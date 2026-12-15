import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));

import { App } from './App';

describe('App Etapa 0 smoke test', () => {
  it('muestra la identidad LIPRE FUCA y el portal público sin requerir login', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'LIPRE FUCA' })).toBeInTheDocument();
    expect(screen.getByText(/Portal Público \(Aficionados — sin registro\)/i)).toBeInTheDocument();
  });

  it('permite cambiar a la vista de acceso autenticado', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Acceso Usuarios/i }));
    expect(screen.getByRole('heading', { name: /Iniciar sesión/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Correo electrónico/i)).toBeInTheDocument();
  });
});
