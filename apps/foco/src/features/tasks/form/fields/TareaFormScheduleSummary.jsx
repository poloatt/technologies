import React, { useState } from 'react';
import { Box, Collapse, Typography } from '@mui/material';
import { addDays, addMinutes, format, isSameDay, isSameYear, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import CollapseChevron from '@shared/components/common/CollapseChevron';
import { collapsePanelProps } from '@shared/styles/collapseSectionStyles';
import {
  InlineDatePicker,
  InlineTimePicker,
  TareaFormSwitch,
  TareaFormPillButton,
  TareaFormRow,
  TareaFormSecondaryLine,
  taskFormOptionRowSx,
  tareaFormErrorTextSx,
  tareaFormPillTextSx,
  tareaFormTimeSeparatorSx,
} from '@shared/components/forms/tareaFormUi';
import { TareaFormIcons } from '@shared/components/forms/tareaFormIcons';
import TareaFormRecurrencePicker, { labelForRrule } from '@shared/components/forms/TareaFormRecurrencePicker';
import { TareaFormDeadlineClearButton } from '@shared/components/forms/TareaFormDeadlineField';
import { mergeDateAndTime, toDateOrNull } from '@shared/utils/tareaFormDateUtils';
import { durationToEnd, followDeadline, getQuickDays } from '../../utils/taskScheduleMove.js';

function formatDay(date, now = new Date()) {
  const pattern = isSameYear(date, now) ? 'd MMM' : 'd MMM yyyy';
  const day = format(date, pattern, { locale: es });
  if (isSameDay(date, now)) return `Hoy, ${day}`;
  if (isSameDay(date, addDays(now, 1))) return `Mañana, ${day}`;
  const weekday = format(date, 'EEE', { locale: es });
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${day}`;
}

/** Días frecuentes y calendario, en el lugar: sin ventana encima del formulario. */
function DayEditor({ value, onChange, onClear, minDate, quickDays = getQuickDays() }) {
  return (
    <Box sx={{ pb: 1 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {quickDays.filter(({ date }) => !minDate || date >= startOfDay(minDate)).map(({ key, label, date }) => (
          <TareaFormPillButton
            key={key}
            onClick={() => onChange(date)}
            active={Boolean(value && isSameDay(value, date))}
          >
            {label}
          </TareaFormPillButton>
        ))}
        {onClear && <TareaFormPillButton onClick={onClear} active={!value}>Sin fecha</TareaFormPillButton>}
      </Box>
      <InlineDatePicker value={value} onChange={onChange} minDate={minDate} />
    </Box>
  );
}

/**
 * Horario de una tarea. La fecha y las horas a la vista son los botones que las editan, y cada editor
 * se abre debajo. La flecha muestra el resto: todo el día, repetición y fecha límite.
 * `undated`: está en el backlog y solo se le puede elegir un día. `onDayClear`: la envía allí.
 */
export default function TareaFormScheduleSummary({
  day,
  onDayChange,
  undated = false,
  onDayClear,
  time,
  onTimeChange,
  allDay,
  onAllDayChange,
  durationMin = 30,
  onDurationChange,
  showDeadline = false,
  deadline: deadlineProp = null,
  onDeadlineChange,
  recurrenceRrule = null,
  onRecurrenceChange,
  showRecurrence = Boolean(onRecurrenceChange),
  readOnly = false,
  errors = {},
  expanded: expandedProp,
  defaultExpanded = false,
  onExpandedChange,
}) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  /** Un solo editor a la vez: 'day' | 'start' | 'end' | 'deadline' */
  const [editor, setEditor] = useState(null);
  const isExpanded = !readOnly && !undated && (expandedProp ?? internalExpanded);

  const start = allDay ? startOfDay(day) : mergeDateAndTime(day, time);
  const end = addMinutes(start, durationMin || 30);
  const deadline = toDateOrNull(deadlineProp);
  const deadlineElsewhere = deadline && !isSameDay(deadline, start);

  const toggleEditor = (name) => setEditor((prev) => (prev === name ? null : name));

  const toggleExpanded = () => {
    const next = !isExpanded;
    if (!next) setEditor(null);
    onExpandedChange?.(next);
    if (expandedProp === undefined) setInternalExpanded(next);
  };

  const syncDeadline = (nextStart) => {
    if (!deadline || !onDeadlineChange) return;
    const next = followDeadline({ deadline, prevStart: start, nextStart });
    if (next.getTime() !== deadline.getTime()) onDeadlineChange(next);
  };

  const handleDay = (value) => {
    if (!value) return;
    const nextDay = startOfDay(value);
    onDayChange(nextDay);
    syncDeadline(allDay ? nextDay : mergeDateAndTime(nextDay, time));
    setEditor(null);
  };

  const handleClear = () => {
    onDayClear();
    setEditor(null);
  };

  const handleStart = (value) => {
    onTimeChange(value);
    syncDeadline(mergeDateAndTime(day, value));
  };

  const handleEnd = (value) => onDurationChange?.(durationToEnd(start, mergeDateAndTime(day, value)));

  const handleDeadline = (value) => {
    if (!value) return;
    const next = mergeDateAndTime(startOfDay(value), deadline || end);
    onDeadlineChange?.(next < start ? start : next);
    setEditor(null);
  };

  const handleAllDay = (checked) => {
    if (checked && (editor === 'start' || editor === 'end')) setEditor(null);
    onAllDayChange?.(checked);
  };

  const pill = (name, label, ariaLabel) => (
    <TareaFormPillButton
      variant="solid"
      disabled={readOnly}
      onClick={() => toggleEditor(name)}
      aria-label={`${ariaLabel}: ${label}`}
      active={editor === name}
    >
      {label}
    </TareaFormPillButton>
  );

  const meta = undated ? '' : [
    allDay ? 'Todo el día' : null,
    recurrenceRrule ? labelForRrule(recurrenceRrule) : null,
    deadlineElsewhere ? `Límite: ${formatDay(deadline)}` : null,
  ].filter(Boolean).join(' • ');
  const error = errors.fechaInicio || errors.fechaFin;

  return (
    <>
      <TareaFormRow icon={TareaFormIcons.schedule} showDivider={false} align="center">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, width: '100%', minWidth: 0 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5 }}>
              {pill('day', undated ? 'Sin fecha' : formatDay(day), 'Fecha')}
              {!allDay && !undated && (
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                  {pill('start', format(start, 'HH:mm'), 'Hora de inicio')}
                  <Box component="span" sx={tareaFormTimeSeparatorSx}>–</Box>
                  {pill('end', `${format(end, 'HH:mm')}${isSameDay(start, end) ? '' : ' +1'}`, 'Hora de fin')}
                </Box>
              )}
            </Box>
            {!isExpanded && meta && <TareaFormSecondaryLine sx={{ mt: 0.5 }}>{meta}</TareaFormSecondaryLine>}
            {error && <Typography sx={tareaFormErrorTextSx}>{error}</Typography>}
          </Box>
          {!readOnly && !undated && (
            <CollapseChevron
              expanded={isExpanded}
              asButton
              onClick={toggleExpanded}
              aria-label={isExpanded ? 'Ocultar opciones de horario' : 'Todo el día, repetición y fecha límite'}
              iconButtonSx={{ flexShrink: 0 }}
            />
          )}
        </Box>
      </TareaFormRow>

      <Collapse in={editor === 'day'} {...collapsePanelProps}>
        <DayEditor value={undated ? null : day} onChange={handleDay} onClear={onDayClear && handleClear} />
      </Collapse>
      <Collapse in={!allDay && (editor === 'start' || editor === 'end')} {...collapsePanelProps}>
        <Box sx={{ display: 'flex', justifyContent: 'center', pb: 1 }}>
          <InlineTimePicker
            key={editor === 'end' ? 'end' : 'start'}
            value={editor === 'end' ? end : start}
            onChange={editor === 'end' ? handleEnd : handleStart}
            onDone={() => setEditor(null)}
          />
        </Box>
      </Collapse>

      <Collapse in={isExpanded} {...collapsePanelProps}>
        <Box sx={{ pl: 4.5, pb: 1 }}>
          {onAllDayChange && (
            <TareaFormSwitch
              checked={allDay}
              onChange={handleAllDay}
              sx={taskFormOptionRowSx}
            />
          )}
          {showRecurrence && onRecurrenceChange && (
            <Box sx={{ ...taskFormOptionRowSx, flexWrap: 'wrap' }}>
              <Typography component="span" sx={tareaFormPillTextSx}>Repetir</Typography>
              <TareaFormRecurrencePicker variant="solid" value={recurrenceRrule} onChange={onRecurrenceChange} />
            </Box>
          )}
          {showDeadline && (
            <Box sx={taskFormOptionRowSx}>
              <Typography component="span" sx={tareaFormPillTextSx}>Fecha límite</Typography>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <TareaFormPillButton
                  onClick={() => toggleEditor('deadline')}
                  aria-label={deadline ? 'Cambiar fecha límite' : 'Agregar fecha límite'}
                  variant={deadline ? 'solid' : 'schedule'}
                  active={editor === 'deadline'}
                >
                  {deadline ? formatDay(deadline) : 'Agregar'}
                </TareaFormPillButton>
                {deadline && <TareaFormDeadlineClearButton onClear={() => onDeadlineChange?.(null)} />}
              </Box>
            </Box>
          )}
        </Box>
      </Collapse>
      <Collapse in={isExpanded && showDeadline && editor === 'deadline'} {...collapsePanelProps}>
        <DayEditor value={deadline} onChange={handleDeadline} minDate={start} />
      </Collapse>
    </>
  );
}
