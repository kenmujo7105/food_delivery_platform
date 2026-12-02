import { useEffect } from 'react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner';
import { registerUnauthorizedCallback } from '@/lib/api-client';
import { queryClient } from '@/lib/query-client';
import { AppRoutes } from '@/routes';

function AuthWatcher() {
  const navigate = useNavigate();
  useEffect(() => {
    registerUnauthorizedCallback(() => {
      toast.error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      navigate('/login', { replace: true });
    });
    return () => registerUnauthorizedCallback(null);
  }, [navigate]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthWatcher />
        <AppRoutes />
        <Toaster position="top-right" richColors closeButton />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
