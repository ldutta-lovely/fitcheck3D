import { useId, useState } from 'react';
import { ChevronDown, Info, RotateCcw, Ruler, Upload } from 'lucide-react';
import { BODY_SHAPES, HEIGHT_OPTIONS_CM, SKIN_TONES } from '../types/schema';
import { cmToFeetInches, kgToLbs } from '../utils/bodyMath';
import MeasurementNumberInput from './MeasurementNumberInput';
import MeasurementSlider from './MeasurementSlider';

const MIN_WEIGHT_KG = 35;
const MAX_WEIGHT_KG = 150;

export default function BodyPanel({
  gender,
  heightCm,
  weightKg,
  shape,
  skinToneId,
  customMeasurements,
  metrics,
  onHeightChange,
  onWeightChange,
  onShapeChange,
  onSkinToneChange,
  onCustomMeasurementsChange,
  onResetBody,
  headerAction,
  avatarInfo = null,
  onUploadGlb = null,
  onClearGlb = null,
}) {
  const [unit, setUnit] = useState('ft_kg'); // 'ft_kg' | 'cm_kg' | 'ft_lbs'
  const [showFineTune, setShowFineTune] = useState(false);
  const panelId = useId();
  const shapes = BODY_SHAPES[gender] || BODY_SHAPES.female;
  const hLabel = cmToFeetInches(heightCm);
  const bmiBand = metrics.bmiBand;

  const usePounds = unit === 'ft_lbs';
  const displayWeight = (kg) => usePounds ? kgToLbs(kg) : kg;
  const weightUnit = usePounds ? 'lbs' : 'kg';
  const weightLabel = usePounds ? 'Weight in pounds' : 'Weight in kilograms';

  function commitWeight(enteredWeight) {
    const kg = usePounds ? enteredWeight / 2.20462 : enteredWeight;
    onWeightChange(Math.max(MIN_WEIGHT_KG, Math.min(MAX_WEIGHT_KG, Math.round(kg))));
  }

  return (
    <aside className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e5ded2] bg-[#fdfcfa]/95 shadow-sm">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#ece6dc] px-4 py-3 max-lg:px-3 max-lg:py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Ruler aria-hidden="true" className="h-4 w-4 shrink-0 text-[#c45531]" />
          <h2 className="text-sm font-bold leading-tight tracking-tight text-[#1a1917]">Your Body Profile</h2>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => setUnit(unit === 'ft_kg' ? 'cm_kg' : unit === 'cm_kg' ? 'ft_lbs' : 'ft_kg')}
            className="rounded-md border border-[#e5ded2] bg-[#f4efe7] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#5b554c] hover:text-[#1a1917] cursor-pointer max-lg:min-h-11"
            title="Switch height/weight units"
          >
            {unit === 'ft_kg' ? 'ft / kg' : unit === 'cm_kg' ? 'cm / kg' : 'ft / lbs'}
          </button>
          <button
            onClick={onResetBody}
            aria-label="Reset measurements"
            className="inline-flex items-center justify-center rounded-md p-1 text-[#7a7369] hover:bg-[#f4efe7] hover:text-[#1a1917] cursor-pointer max-lg:h-11 max-lg:w-11"
            title="Reset measurements"
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
          {headerAction}
        </div>
      </div>

      <div className="panel-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {/* HEIGHT SELECTOR (4'0" to 6'6") */}
        <section>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label htmlFor={`${panelId}-height-select`} className="text-xs font-semibold text-[#3f3a34]">
              Height
            </label>
            <span className="text-xs font-bold text-[#1a1917]">
              {hLabel.label}{' '}
              <span className="font-normal text-[#7a7369]">({heightCm} cm)</span>
            </span>
          </div>

          <select
            id={`${panelId}-height-select`}
            value={
              HEIGHT_OPTIONS_CM.reduce((prev, curr) =>
                Math.abs(curr.cm - heightCm) < Math.abs(prev.cm - heightCm) ? curr : prev
              ).cm
            }
            onChange={(e) => onHeightChange(Number(e.target.value))}
            className="mb-2.5 w-full rounded-xl border border-[#dfd8cc] bg-[#faf7f2] px-3 py-2 text-xs font-semibold text-[#1a1917] outline-none focus:border-[#c45531] cursor-pointer max-lg:min-h-11 max-lg:text-base"
          >
            {HEIGHT_OPTIONS_CM.map((opt) => (
              <option key={opt.cm} value={opt.cm}>
                {opt.fullLabel}
              </option>
            ))}
          </select>

          <MeasurementSlider
            label="Height"
            valueText={unit === 'cm_kg' ? `${heightCm} centimeters` : `${hLabel.ft} feet ${hLabel.inch} inches`}
            min={122}
            max={198}
            value={heightCm}
            onChange={onHeightChange}
          />
          <div className="mt-1 flex justify-between text-[10px] text-[#8a8277]">
            <span>{unit === 'cm_kg' ? '122 cm' : "4'0\""}</span>
            <span>{unit === 'cm_kg' ? '160 cm' : "5'3\""}</span>
            <span>{unit === 'cm_kg' ? '198 cm' : "6'6\""}</span>
          </div>
        </section>

        {/* WEIGHT INPUT + SLIDER */}
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor={`${panelId}-weight-input`} className="text-xs font-semibold text-[#3f3a34]">
              Weight
            </label>
            <div className="flex items-center gap-1.5">
              <MeasurementNumberInput
                id={`${panelId}-weight-input`}
                label={weightLabel}
                min={displayWeight(MIN_WEIGHT_KG)}
                max={displayWeight(MAX_WEIGHT_KG)}
                value={displayWeight(weightKg)}
                onCommit={commitWeight}
                className="w-16 rounded-lg border border-[#dfd8cc] bg-[#faf7f2] px-2 py-1 text-right text-xs font-bold text-[#1a1917] outline-none focus:border-[#c45531] max-lg:min-h-11 max-lg:text-base"
              />
              <span className="text-xs font-medium text-[#7a7369]">
                {weightUnit}
              </span>
            </div>
          </div>

          <MeasurementSlider
            label={weightLabel}
            valueText={`${displayWeight(weightKg)} ${weightUnit}`}
            min={MIN_WEIGHT_KG}
            max={MAX_WEIGHT_KG}
            value={weightKg}
            onChange={onWeightChange}
          />
          <div className="mt-1 flex justify-between text-[10px] text-[#8a8277]">
            <span>{displayWeight(MIN_WEIGHT_KG)} {weightUnit}</span>
            <span>{Math.round(displayWeight((MIN_WEIGHT_KG + MAX_WEIGHT_KG) / 2))} {weightUnit}</span>
            <span>{displayWeight(MAX_WEIGHT_KG)} {weightUnit}</span>
          </div>
        </section>

        {/* AUTOMATIC BMI & APPEARANCE INDICATOR */}
        <section className="rounded-xl border border-[#ece6dc] bg-[#f8f4ed] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6e6961]">
              Calculated BMI
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
              style={{ backgroundColor: bmiBand.color }}
            >
              {bmiBand.label}
            </span>
          </div>

          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl text-[#1a1917]">{metrics.bmi}</span>
            <span className="text-[11px] text-[#7a7369]">kg/m² · {bmiBand.range}</span>
            {metrics.buildToneLabel && (
              <span className="ml-auto rounded-full bg-white/85 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#5b554c]">
                {metrics.buildToneLabel}
              </span>
            )}
          </div>

          {/* Spectrum bar */}
          <div
            className="relative mt-2.5 h-2 w-full rounded-full"
            style={{
              background:
                'linear-gradient(to right, #5a7a9a 0%, #4a6b5b 32%, #b87635 66%, #c45531 100%)',
            }}
          >
            <div
              className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#1a1917] shadow-sm transition-all duration-200"
              style={{ left: `${bmiBand.markerPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[9px] font-medium text-[#8a8277]">
            <span>Slender</span>
            <span>Balanced</span>
            <span>Curvy/Solid</span>
            <span>Plus</span>
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-[#5b554c]">
            {bmiBand.note}
          </p>
          <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#fdfcfa] px-2 py-1.5 text-[10px] text-[#7a7369]">
            <Info aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-[#c45531]" />
            <span>
              BMI alone doesn&apos;t define shape — refine your build below for a truer silhouette.
            </span>
          </div>
        </section>

        {/* BODY SHAPE SELECTOR */}
        <section>
          <div className="mb-2 text-xs font-semibold text-[#3f3a34]">Body Frame / Shape</div>
          <div className="grid grid-cols-2 gap-1.5">
            {shapes.map((s) => {
              const active = shape === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => onShapeChange(s.id)}
                  aria-pressed={active}
                  className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                    active
                      ? 'border-[#1a1917] bg-[#1a1917] text-[#fdfcfa] shadow-xs'
                      : 'border-[#e5ded2] bg-[#faf7f2] text-[#3f3a34] hover:border-[#bfb5a4]'
                  }`}
                >
                  <div className="text-xs font-bold leading-tight">{s.label}</div>
                  <div
                    className={`mt-0.5 text-[10px] leading-tight ${
                      active ? 'text-[#d9d2c7]' : 'text-[#7a7369]'
                    }`}
                  >
                    {s.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* SKIN TONE */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#3f3a34]">Skin Tone</span>
            <span className="text-[11px] text-[#7a7369]">
              {SKIN_TONES.find((t) => t.id === skinToneId)?.label}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1.5">
            {SKIN_TONES.map((t) => {
              const active = skinToneId === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => onSkinToneChange(t.id)}
                  aria-label={t.label}
                  aria-pressed={active}
                  title={t.label}
                  className={`h-8 w-8 rounded-full transition-transform cursor-pointer ${
                    active
                      ? 'scale-110 ring-2 ring-[#1a1917] ring-offset-2 ring-offset-[#fdfcfa]'
                      : 'hover:scale-105 border border-[#d6cfc2]'
                  }`}
                  style={{ backgroundColor: t.hex }}
                />
              );
            })}
          </div>
        </section>

        {/* ESTIMATED MEASUREMENTS + OPTIONAL MANUAL OVERRIDE */}
        <section className="rounded-xl border border-[#ece6dc] bg-[#faf7f2] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6e6961]">
              {metrics.hasCustomMeasurements ? 'Custom Measurements' : 'Estimated Measurements'}
            </span>
            <button
              type="button"
              onClick={() => setShowFineTune((v) => !v)}
              aria-expanded={showFineTune}
              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#c45531] hover:underline cursor-pointer max-lg:min-h-11"
            >
              {showFineTune ? 'Done' : 'Fine-tune'}
              <ChevronDown aria-hidden="true" className={`h-3 w-3 transition-transform ${showFineTune ? 'rotate-180' : ''}`} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              { key: 'chest', label: gender === 'female' ? 'Bust' : 'Chest', inVal: metrics.measurementsIn.chest, cmVal: metrics.measurementsCm.chest, minCm: 66, maxCm: 150 },
              { key: 'waist', label: 'Waist', inVal: metrics.measurementsIn.waist, cmVal: metrics.measurementsCm.waist, minCm: 50, maxCm: 145 },
              { key: 'hip', label: 'Hip', inVal: metrics.measurementsIn.hip, cmVal: metrics.measurementsCm.hip, minCm: 72, maxCm: 160 },
              { key: 'shoulder', label: 'Shoulder', inVal: metrics.measurementsIn.shoulder, cmVal: metrics.measurementsCm.shoulder },
            ].map((row) => {
              const isOverridden = Boolean(customMeasurements?.[row.key]);
              const canEdit = showFineTune && row.key !== 'shoulder';
              const isCm = unit === 'cm_kg';
              return (
                <div
                  key={row.label}
                  className={`flex items-center justify-between rounded-lg bg-[#fdfcfa] px-2.5 py-1.5 border ${
                    isOverridden ? 'border-[#c45531]/40' : 'border-[#ece6dc]'
                  }`}
                >
                  <span className="text-[11px] text-[#6e6961]">{row.label}</span>
                  {canEdit ? (
                    <MeasurementNumberInput
                      label={`${row.label} measurement in ${isCm ? 'cm' : 'inches'}`}
                      value={isCm ? row.cmVal : row.inVal}
                      min={isCm ? row.minCm : Math.round(row.minCm / 2.54)}
                      max={isCm ? row.maxCm : Math.round(row.maxCm / 2.54)}
                      onCommit={(raw) => {
                        const cm = isCm ? Math.round(raw) : Math.round(raw * 2.54);
                        onCustomMeasurementsChange?.({
                          ...(customMeasurements || {}),
                          [row.key]: Math.max(row.minCm, Math.min(row.maxCm, cm)),
                        });
                      }}
                      className="w-14 rounded border border-[#dfd8cc] bg-[#faf7f2] px-1.5 py-0.5 text-right text-[11px] font-bold text-[#1a1917] outline-none focus:border-[#c45531] max-lg:min-h-11 max-lg:w-16 max-lg:text-base"
                    />
                  ) : (
                    <span className="font-bold text-[#1a1917]">
                      {isCm ? `${row.cmVal} cm` : `${row.inVal}"`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {showFineTune && (
            <div className="mt-2 flex items-center justify-between text-[10px] text-[#7a7369]">
              <span>Edit in {unit === 'cm_kg' ? 'cm' : 'inches'} for exact sizing</span>
              {metrics.hasCustomMeasurements && (
                <button
                  type="button"
                  onClick={() => onCustomMeasurementsChange?.(null)}
                  className="font-semibold text-[#c45531] hover:underline cursor-pointer"
                >
                  Reset to auto
                </button>
              )}
            </div>
          )}
        </section>

        {/* CALIBRATED AVATAR MEASUREMENTS */}
        <section className="rounded-xl border border-[#ece6dc] bg-[#faf7f2] p-3">
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6e6961]">
            Avatar measurement accuracy
          </h3>

          {(() => {
            const report = avatarInfo?.measurementReport;
            const regions = ['chest', 'waist', 'hip'];

            if (!report?.measurements) {
              return (
                <p className="text-xs text-[#7a7369]">
                  Geometric measurements unavailable for this avatar.
                </p>
              );
            }

            const current = regions.every(
              (key) => report.targets?.[key] === metrics.measurementsCm[key]
            );

            if (!current) {
              return (
                <p className="text-xs text-[#7a7369]">
                  Updating avatar measurements...
                </p>
              );
            }

            const rows = regions.map((key) => {
              const measurement = report.measurements[key];
              const target = report.targets[key];

              const actual =
                measurement?.status === 'measured' &&
                Number.isFinite(measurement.circumferenceCm)
                  ? measurement.circumferenceCm
                  : null;

              return {
                key,
                target,
                actual,
                difference: actual === null
                  ? null
                  : Number((actual - target).toFixed(1)),
              };
            });

            const complete = rows.every(
              (row) => row.difference !== null
            );

            const accurate = complete && rows.every(
              (row) => Math.abs(row.difference) <= 0.5
            );

            return (
              <>
                <p className="mb-2 text-xs font-semibold text-[#6e6961]">
                  {!complete
                    ? 'Measurements incomplete'
                    : accurate
                      ? 'Within 0.5 cm tolerance'
                      : 'Outside measurement tolerance'}
                </p>

                <table className="w-full text-[11px] text-[#1a1917]">
                  <thead>
                    <tr className="text-[#7a7369]">
                      <th scope="col" className="text-left">Region</th>
                      <th scope="col" className="text-right">Target</th>
                      <th scope="col" className="text-right">Avatar</th>
                      <th scope="col" className="text-right">Diff.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.key}>
                        <th scope="row" className="py-1.5 text-left font-normal capitalize">
                          {row.key === 'chest' && gender === 'female'
                            ? 'Bust'
                            : row.key}
                        </th>
                        <td className="text-right">{row.target.toFixed(1)}</td>
                        <td className="text-right">
                          {row.actual?.toFixed(1) ?? 'N/A'}
                        </td>
                        <td className={`text-right font-semibold ${
                          row.difference !== null &&
                          Math.abs(row.difference) <= 0.5
                            ? 'text-[#4a6b5b]'
                            : 'text-[#c45531]'
                        }`}>
                          {row.difference === null
                            ? 'N/A'
                            : `${row.difference > 0 ? '+' : ''}${row.difference.toFixed(1)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <p className="mt-2 text-[10px] text-[#7a7369]">
                  Calibration: {report.status}. All values in cm.
                  Geometric estimates, not physical measurements.
                </p>
              </>
            );
          })()}
        </section>

        {/* OPTIONAL REALISTIC GLB BASE MESH UPLOAD */}
        {onUploadGlb && (
          <section className="rounded-xl border border-dashed border-[#d6cfc2] bg-[#faf7f2] p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-[#3f3a34]">3D Base Mesh (.glb)</div>
                <div className="text-[10px] text-[#7a7369]">
                  {avatarInfo?.mode === 'glb'
                    ? `Active: ${avatarInfo.name} (${avatarInfo.morphs?.length || 0} morphs)`
                    : 'Using procedural body (upload MPFB2 .glb for realism)'}
                </div>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <label className="file-control flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#dfd8cc] bg-[#fdfcfa] py-1.5 text-[11px] font-semibold text-[#1a1917] transition hover:border-[#c45531] hover:text-[#c45531]">
                <Upload aria-hidden="true" className="h-3 w-3" />
                <span>{avatarInfo?.mode === 'glb' ? 'Swap .glb' : 'Upload .glb'}</span>
                <input
                  type="file"
                  accept=".glb,.gltf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadGlb(file);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
              {avatarInfo?.mode === 'glb' && onClearGlb && (
                <button
                  type="button"
                  onClick={onClearGlb}
                  aria-label="Reset 3D base mesh"
                  className="rounded-lg border border-[#dfd8cc] bg-[#fdfcfa] px-2.5 py-1.5 text-[11px] font-semibold text-[#8a8277] hover:text-[#c45531] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
