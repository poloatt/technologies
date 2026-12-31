import React, { lazy, Suspense, useEffect, useState, useCallback } from 'react';
import { Box, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { CommonForm } from '@shared/components/common';
import clienteAxios from '@shared/config/axios';
import { useSnackbar } from 'notistack';
import { useAPI } from '@shared/hooks/useAPI';
import { FinanzasSectionNav } from '../finanzas';
import { FinanzasHubPeriodProvider } from '../finanzas/hub/finanzasHubPeriod';
import FinanzasHubPeriodBar from '../finanzas/hub/FinanzasHubPeriodBar';
import FinanzasPropiedadesHubSection from '../finanzas/hub/FinanzasPropiedadesHubSection';
import { InventarioHubSection } from '../inventario/hub';
import { hubEyebrowSx } from '@shared/tipografia';
import { cajaPageLayoutSx } from '../navigation/cajaPageLayoutSx';

const TransaccionForm = lazy(() => import('../finanzas/transacciones/TransaccionForm'));

export default function Finanzas() {
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const [openCuenta, setOpenCuenta] = useState(false);
  const [openMoneda, setOpenMoneda] = useState(false);
  const [openTransaccion, setOpenTransaccion] = useState(false);

  const { data: monedasData } = useAPI('/api/monedas');
  const monedas = monedasData?.docs || [];

  const formFieldsCuenta = [
    { name: 'nombre', label: 'Nombre', type: 'text', required: true },
    { name: 'numero', label: 'Número', type: 'text', required: true },
    {
      name: 'tipo',
      label: 'Tipo',
      type: 'select',
      required: true,
      options: [
        { value: 'EFECTIVO', label: 'Efectivo' },
        { value: 'BANCO', label: 'Banco' },
        { value: 'MERCADO_PAGO', label: 'Mercado Pago' },
        { value: 'CRIPTO', label: 'Cripto' },
        { value: 'OTRO', label: 'Otro' },
      ],
    },
    {
      name: 'monedaId',
      label: 'Moneda',
      type: 'select',
      required: true,
      options: monedas.map((m) => ({
        value: m._id || m.id,
        label: `${m.nombre} (${m.simbolo})`,
      })),
    },
  ];

  const formFieldsMoneda = [
    { name: 'codigo', label: 'Código', type: 'text', required: true },
    { name: 'nombre', label: 'Nombre', type: 'text', required: true },
    { name: 'simbolo', label: 'Símbolo', type: 'text', required: true },
  ];

  const formFieldsTransaccion = [
    { name: 'descripcion', label: 'Descripción', type: 'text', required: true },
    { name: 'monto', label: 'Monto', type: 'number', required: true },
    { name: 'fecha', label: 'Fecha', type: 'date', required: true },
    { name: 'cuenta', label: 'Cuenta', type: 'select', required: true, options: [] },
    {
      name: 'moneda',
      label: 'Moneda',
      type: 'select',
      required: true,
      options: monedas.map((m) => ({
        value: m._id || m.id,
        label: `${m.nombre} (${m.simbolo})`,
      })),
    },
  ];

  const handleSubmitCuenta = useCallback(async (data) => {
    await clienteAxios.post('/api/cuentas', data);
    enqueueSnackbar('Cuenta creada exitosamente', { variant: 'success' });
    setOpenCuenta(false);
  }, [enqueueSnackbar]);

  const handleSubmitMoneda = useCallback(async (data) => {
    await clienteAxios.post('/api/monedas', data);
    enqueueSnackbar('Moneda creada exitosamente', { variant: 'success' });
    setOpenMoneda(false);
  }, [enqueueSnackbar]);

  const handleSubmitTransaccion = useCallback(async (data) => {
    const cuentaId = data.cuenta?._id || data.cuenta?.id || data.cuenta;
    await clienteAxios.post('/api/transacciones', {
      descripcion: data.descripcion,
      monto: parseFloat(data.monto),
      fecha: data.fecha,
      categoria: data.categoria,
      estado: data.estado || 'PAGADO',
      cuenta: cuentaId,
      tipo: data.tipo || 'INGRESO',
      ...(data.moneda ? { moneda: data.moneda } : {}),
      ...(data.contacto ? { contacto: data.contacto } : {}),
    });
    setOpenTransaccion(false);
    window.dispatchEvent(new Event('transaccionesRefreshed'));
  }, []);

  useEffect(() => {
    const handleHeaderAdd = (e) => {
      if (e.detail?.type === 'transacciones') setOpenTransaccion(true);
      if (e.detail?.type === 'cuentas') setOpenCuenta(true);
      if (e.detail?.type === 'monedas') setOpenMoneda(true);
      if (e.detail?.type === 'recurrente') {
        navigate('/finanzas/recurrente', { state: { openAdd: true } });
      }
    };
    window.addEventListener('headerAddButtonClicked', handleHeaderAdd);
    return () => window.removeEventListener('headerAddButtonClicked', handleHeaderAdd);
  }, [navigate]);

  return (
    <Box
      component="main"
      className="page-main-content"
      sx={{ ...cajaPageLayoutSx, display: 'flex', flexDirection: 'column', pt: 0 }}
    >
      <CommonForm
        open={openCuenta}
        onClose={() => setOpenCuenta(false)}
        onSubmit={handleSubmitCuenta}
        title="Nueva Cuenta"
        fields={formFieldsCuenta}
        initialData={{}}
        isEditing={false}
      />
      <CommonForm
        open={openMoneda}
        onClose={() => setOpenMoneda(false)}
        onSubmit={handleSubmitMoneda}
        title="Nueva Moneda"
        fields={formFieldsMoneda}
        initialData={{}}
        isEditing={false}
      />
      {openTransaccion && (
        <Suspense fallback={null}>
          <TransaccionForm
            open={openTransaccion}
            onClose={() => setOpenTransaccion(false)}
            onSubmit={handleSubmitTransaccion}
            initialData={{}}
            isEditing={false}
          />
        </Suspense>
      )}

      <FinanzasHubPeriodProvider>
        <FinanzasHubPeriodBar />
        <FinanzasSectionNav />
      </FinanzasHubPeriodProvider>

      {/* Fuera del provider: el período no afecta a los bienes. */}
      <Box
        component="nav"
        aria-labelledby="hub-patrimonio"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
          width: '100%',
          '& .hub-section-card': { minHeight: 'auto', height: 'auto' },
          '& .hub-section-body': { minHeight: 'auto', flex: '0 1 auto' },
        }}
      >
        <Typography id="hub-patrimonio" component="h2" sx={{ ...hubEyebrowSx, mb: 0 }}>
          Patrimonio
        </Typography>
        <FinanzasPropiedadesHubSection />
        <InventarioHubSection />
      </Box>
    </Box>
  );
}
