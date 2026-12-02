/** A box in fractions (0–1) of a picture's width and height. */
export interface FracBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A box in CSS pixels, relative to the container. */
export interface PxBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where a part of a picture lands on screen once the picture is drawn with `object-fit: cover`
 * in a container: the picture is scaled to cover the whole box, then shifted by `object-position`
 * (`pos` = [x, y] in fractions, [0.5, 0.5] = centred), and the overflow is cropped.
 */
export function coverRect(
  container: { width: number; height: number },
  picture: { width: number; height: number },
  pos: readonly [number, number],
  box: FracBox,
): PxBox {
  const scale = Math.max(container.width / picture.width, container.height / picture.height);
  const w = picture.width * scale;
  const h = picture.height * scale;
  const offsetX = (container.width - w) * pos[0];
  const offsetY = (container.height - h) * pos[1];
  return {
    left: offsetX + box.x * w,
    top: offsetY + box.y * h,
    width: box.w * w,
    height: box.h * h,
  };
}
