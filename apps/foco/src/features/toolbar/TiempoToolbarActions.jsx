import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  CalendarTodayOutlined,
  DeleteOutlined,
  Google as GoogleIcon,
} from '@mui/icons-material';
import { SystemButtons } from '@shared/components/common/SystemButtons';
import { TOOLBAR_ACTION_BUTTON_SX, ToolbarAddButton } from '@shared/components/common/ToolbarAddButton';
import { useActionHistory } from '@shared/context/ActionHistoryContext';
import { useUndoScope } from '@shared/hooks/useScopedUndo';
import { getIconByKey } from '@shared/navigation/menuIcons';
import { matchTiempoSection } from '@shared/navigation/tiempoToolbarPaths';
import { TIEMPO_ICON_KEYS } from '@shared/navigation/tiempoIconKeys';
import { toggleTareasPageView, useTareasPageView } from '../tasks/list/useTareasPageView';

const ScopedUndoButton = SystemButtons.ScopedUndoButton;

const ObjetivosIcon = getIconByKey(TIEMPO_ICON_KEYS.objetivos);
const TareasMenuIcon = getIconByKey(TIEMPO_ICON_KEYS.tareas);

/**
 * Acciones de contexto del módulo Tiempo (no navegación).
 * Usar en overlay móvil del Hub/Agenda o en el centro de Tareas en desktop.
 */
export default function TiempoToolbarActions({ section: sectionProp, dense = false }) {
  const { pathname } = useLocation();
  const section = sectionProp || matchTiempoSection(pathname);
  const [hasSelectedItems, setHasSelectedItems] = useState(false);
  const tareasPageView = useTareasPageView();
  const isTareasAgendaView = section === 'tareas' && tareasPageView === 'agenda';
  const undoScope = useUndoScope();
  const { getUndoCountForScope } = useActionHistory();
  const undoCount = undoScope ? getUndoCountForScope(undoScope) : 0;
  const showUndo = undoCount > 0;

  useEffect(() => {
    const handleSelectionChange = (event) => {
      setHasSelectedItems(!!event.detail?.hasSelections);
    };
    window.addEventListener('selectionChanged', handleSelectionChange);
    return () => window.removeEventListener('selectionChanged', handleSelectionChange);
  }, []);

  const undoAction = useMemo(() => (showUndo ? {
    key: 'undo',
    icon: <ScopedUndoButton buttonSx={TOOLBAR_ACTION_BUTTON_SX} scope={undoScope} />,
    label: 'Deshacer última acción',
    tooltip: `Deshacer última acción (${undoCount})`,
  } : null), [showUndo, undoCount, undoScope]);

  const actions = useMemo(() => {
    if (section === 'archivo') {
      return undoAction ? [undoAction] : [];
    }

    const list = [
      ...(undoAction ? [undoAction] : []),
      ...(section === 'tareas' ? [{
        key: 'googleTasks',
        icon: <GoogleIcon sx={{ color: '#fff' }} />,
        label: 'Google Sync',
        tooltip: 'Google Sync',
        color: '#fff',
        hoverColor: '#fff',
        buttonSx: {
          ...TOOLBAR_ACTION_BUTTON_SX,
          color: '#fff',
          '& .MuiSvgIcon-root': {
            ...(TOOLBAR_ACTION_BUTTON_SX['& .MuiSvgIcon-root'] || {}),
            color: '#fff',
          },
          '&:hover': {
            backgroundColor: 'action.hover',
            color: '#fff',
            '& .MuiSvgIcon-root': { color: '#fff' },
          },
        },
        onClick: (e) => {
          e?.currentTarget?.blur();
          window.dispatchEvent(new CustomEvent('openGoogleTasksConfig'));
        },
      }] : []),
      ...(section === 'tareas' ? [{
        key: 'toggleAgendaView',
        icon: isTareasAgendaView ? <TareasMenuIcon /> : <CalendarTodayOutlined />,
        label: isTareasAgendaView ? 'Ver lista' : 'Ver agenda',
        tooltip: isTareasAgendaView ? 'Ver lista de tareas' : 'Ver agenda',
        color: isTareasAgendaView ? 'primary.main' : 'text.secondary',
        hoverColor: 'primary.main',
        buttonSx: {
          ...TOOLBAR_ACTION_BUTTON_SX,
          ...(isTareasAgendaView && {
            bgcolor: 'action.selected',
            '&:hover': { bgcolor: 'action.selected' },
          }),
        },
        onClick: () => toggleTareasPageView(tareasPageView),
      }, {
        key: 'objetivos',
        icon: <ObjetivosIcon />,
        label: 'Objetivos',
        tooltip: 'Objetivos',
        color: 'text.secondary',
        hoverColor: 'primary.main',
        buttonSx: TOOLBAR_ACTION_BUTTON_SX,
        onClick: () => window.dispatchEvent(new CustomEvent('openObjetivos')),
      }] : []),
      {
        key: 'deleteSelected',
        icon: <DeleteOutlined />,
        label: 'Eliminar',
        tooltip: 'Eliminar seleccionadas',
        color: 'error.main',
        hoverColor: 'error.main',
        buttonSx: TOOLBAR_ACTION_BUTTON_SX,
        show: hasSelectedItems,
        onClick: () => window.dispatchEvent(new CustomEvent('deleteSelectedTasks')),
      },
    ];

    list.push({
      key: 'add',
      icon: (
        <ToolbarAddButton
          buttonSx={TOOLBAR_ACTION_BUTTON_SX}
          aria-label="Nueva tarea"
          onClick={() => window.dispatchEvent(new CustomEvent('addTask'))}
        />
      ),
      label: 'Nueva tarea',
    });

    return list;
  }, [hasSelectedItems, isTareasAgendaView, section, tareasPageView, undoAction]);

  if (!section) return null;
  if (actions.length === 0) return null;

  return (
    <SystemButtons
      actions={actions}
      gap={dense ? { xs: 0.02, sm: 0.1 } : { xs: 0.02, sm: 0.1 }}
    />
  );
}
