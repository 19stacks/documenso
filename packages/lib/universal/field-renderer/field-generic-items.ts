import { DEFAULT_RECT_BACKGROUND, getRecipientColorStyles } from '@documenso/ui/lib/recipient-colors';
import Konva from 'konva';

import type { FieldToRender, RenderFieldElementOptions } from './field-renderer';
import { calculateFieldPosition } from './field-renderer';

export const konvaTextFontFamily =
  '"Noto Sans", "Noto Sans Japanese", "Noto Sans Chinese", "Noto Sans Korean", sans-serif';
export const konvaTextFill = 'black';

/** Konva name of the recipient label drawn above a field while editing. */
export const RECIPIENT_NAME_LABEL = 'recipient-name';

/** Groups whose bounds have already been patched, so this stays idempotent. */
const boundsPatchedGroups = new WeakSet<Konva.Group>();

/**
 * Keep the recipient's name out of the field's measured bounds.
 *
 * The name is drawn above the field, as a child of the field's group, so it
 * moves and scales with the field. But Konva measures a group as the union
 * of its children, and the label sits at `y = -(fontSize + 4)` — so the
 * group measures 18px taller than the field, starting 18px higher up.
 *
 * Two things read that measurement, and both were wrong because of it:
 *
 * - the editor saves a moved or resized field from
 *   `fieldGroup.getClientRect()`, so dropping a field on a line stored the
 *   *label's* top edge and the field came back 18px below where it was put.
 *   The same miss every time, which reads as the field refusing to sit
 *   where you place it;
 * - `Konva.Transformer` sizes its handles from the same call, so the
 *   handles wrapped the label too and you were dragging an edge that was
 *   not the edge you could see.
 *
 * Resizing compounded it: the stored height included the label, so the
 * field was redrawn taller than it was drawn, and grew again on the next
 * resize.
 *
 * The label is hidden for the duration of the measurement and restored
 * immediately, within one synchronous call, so nothing is ever drawn
 * without it. `Konva.Container.getClientRect` skips children that are not
 * visible, which is what makes this work.
 */
export const excludeRecipientNameFromBounds = (fieldGroup: Konva.Group): void => {
  if (boundsPatchedGroups.has(fieldGroup)) {
    return;
  }

  boundsPatchedGroups.add(fieldGroup);

  const measure = fieldGroup.getClientRect.bind(fieldGroup);

  // Looked up per call rather than captured: the label is rebuilt on every
  // render, and the group is reused across renders.
  fieldGroup.getClientRect = (config) => {
    const label = fieldGroup.findOne<Konva.Text>(`.${RECIPIENT_NAME_LABEL}`);

    if (!label || !label.visible()) {
      return measure(config);
    }

    label.visible(false);

    try {
      return measure(config);
    } finally {
      label.visible(true);
    }
  };
};

export const upsertFieldGroup = (field: FieldToRender, options: RenderFieldElementOptions): Konva.Group => {
  const { pageWidth, pageHeight, pageLayer, editable, scale } = options;

  const { fieldX, fieldY, fieldWidth, fieldHeight } = calculateFieldPosition(field, pageWidth, pageHeight);

  const fieldGroup: Konva.Group =
    pageLayer.findOne(`#${field.renderId}`) ||
    new Konva.Group({
      id: field.renderId,
      name: 'field-group',
    });

  excludeRecipientNameFromBounds(fieldGroup);

  const maxXPosition = (pageWidth - fieldWidth) * scale;
  const maxYPosition = (pageHeight - fieldHeight) * scale;

  fieldGroup.setAttrs({
    scaleX: 1,
    scaleY: 1,
    x: fieldX,
    y: fieldY,
    draggable: editable,
    opacity: options.fieldCanvasStyle?.opacity ?? 1,
    dragBoundFunc: (pos) => {
      const newX = Math.max(0, Math.min(maxXPosition, pos.x));
      const newY = Math.max(0, Math.min(maxYPosition, pos.y));

      return { x: newX, y: newY };
    },
  } satisfies Partial<Konva.GroupConfig>);

  return fieldGroup;
};

export const upsertFieldRect = (field: FieldToRender, options: RenderFieldElementOptions): Konva.Rect => {
  const { pageWidth, pageHeight, mode, pageLayer, color } = options;
  const { fieldCanvasStyle } = options;

  const { fieldWidth, fieldHeight } = calculateFieldPosition(field, pageWidth, pageHeight);

  const fieldRect: Konva.Rect =
    pageLayer.findOne(`#${field.renderId}-rect`) ||
    new Konva.Rect({
      id: `${field.renderId}-rect`,
      name: 'field-rect',
    });

  fieldRect.setAttrs({
    width: fieldWidth,
    height: fieldHeight,
    fill: fieldCanvasStyle?.backgroundColor ?? DEFAULT_RECT_BACKGROUND,
    stroke: fieldCanvasStyle?.borderColor ?? (color ? getRecipientColorStyles(color).baseRing : '#e5e7eb'),
    strokeWidth: fieldCanvasStyle?.borderWidth ?? 2,
    cornerRadius: fieldCanvasStyle?.borderRadius ?? 2,
    strokeScaleEnabled: false,
    visible: mode !== 'export',
  } satisfies Partial<Konva.RectConfig>);

  return fieldRect;
};

export const upsertRecipientNameLabel = (
  field: FieldToRender,
  options: RenderFieldElementOptions,
): Konva.Text | null => {
  const { pageWidth, pageHeight, mode, color, recipientName } = options;

  if (!recipientName || mode !== 'edit' || !color) {
    return null;
  }

  const { fieldWidth } = calculateFieldPosition(field, pageWidth, pageHeight);

  const nameFontSize = 14;
  const nameY = -(nameFontSize + 4);

  const nameText = new Konva.Text({
    id: `${field.renderId}-recipient-name`,
    name: RECIPIENT_NAME_LABEL,
    listening: false,
  });

  nameText.setAttrs({
    x: 0,
    y: nameY,
    text: recipientName,
    fontSize: nameFontSize,
    fontFamily: konvaTextFontFamily,
    fontStyle: 'bold',
    fill: konvaTextFill,
    width: fieldWidth,
    align: 'center',
    ellipsis: true,
    wrap: 'none',
  } satisfies Partial<Konva.TextConfig>);

  return nameText;
};

export const createSpinner = ({ fieldWidth, fieldHeight }: { fieldWidth: number; fieldHeight: number }) => {
  const loadingGroup = new Konva.Group({
    name: 'loading-spinner-group',
    listening: false,
  });

  const rect = new Konva.Rect({
    x: 4,
    y: 4,
    width: fieldWidth - 8,
    height: fieldHeight - 8,
    fill: 'white',
    opacity: 0.8,
  });

  const maxSpinnerSize = 10;
  const smallerDimension = Math.min(fieldWidth, fieldHeight);
  const spinnerSize = Math.min(smallerDimension, maxSpinnerSize);

  const spinner = new Konva.Arc({
    x: fieldWidth / 2,
    y: fieldHeight / 2,
    innerRadius: spinnerSize,
    outerRadius: spinnerSize / 2,
    angle: 270,
    rotation: 0,
    fill: 'rgba(122, 195, 85, 1)',
    lineCap: 'round',
  });

  rect.moveToTop();
  spinner.moveToTop();

  loadingGroup.add(rect);
  loadingGroup.add(spinner);

  const anim = new Konva.Animation((frame) => {
    spinner.rotate(180 * (frame.timeDiff / 500));
  });

  anim.start();

  return loadingGroup;
};

type CreateFieldHoverInteractionOptions = {
  options: RenderFieldElementOptions;
  fieldGroup: Konva.Group;
  fieldRect: Konva.Rect;
};

/**
 * Adds smooth transition-like behavior for hover effects to the field group and rectangle.
 */
export const createFieldHoverInteraction = ({ options, fieldGroup, fieldRect }: CreateFieldHoverInteractionOptions) => {
  const { mode } = options;

  if (mode === 'export' || !options.color) {
    return;
  }

  if (options.fieldCanvasStyle?.backgroundColor) {
    return;
  }

  const hoverColor = getRecipientColorStyles(options.color).baseRingHover;

  fieldGroup.on('mouseover', () => {
    const layer = fieldRect.getLayer();
    if (!layer) {
      return;
    }

    new Konva.Tween({
      node: fieldRect,
      duration: 0.3,
      fill: hoverColor,
    }).play();
  });

  fieldGroup.on('mouseout', () => {
    const layer = fieldRect.getLayer();
    if (!layer) {
      return;
    }

    new Konva.Tween({
      node: fieldRect,
      duration: 0.3,
      fill: DEFAULT_RECT_BACKGROUND,
    }).play();
  });

  fieldGroup.on('transformstart', () => {
    const layer = fieldRect.getLayer();
    if (!layer) {
      return;
    }

    new Konva.Tween({
      node: fieldRect,
      duration: 0.3,
      fill: hoverColor,
    }).play();
  });

  fieldGroup.on('transformend', () => {
    const layer = fieldRect.getLayer();
    if (!layer) {
      return;
    }

    new Konva.Tween({
      node: fieldRect,
      duration: 0.3,
      fill: DEFAULT_RECT_BACKGROUND,
    }).play();
  });
};
