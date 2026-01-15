#!/usr/bin/env python3
"""Generate PNG icons from the icon design with anti-aliasing."""

from PIL import Image, ImageDraw

ORANGE = (249, 115, 22, 255)  # #F97316

# Supersampling factor for anti-aliasing
SUPERSAMPLE = 4


def create_icon(size):
    """Create icon at specified size with transparent background and anti-aliasing."""
    # Draw at higher resolution for anti-aliasing
    large_size = size * SUPERSAMPLE
    img = Image.new('RGBA', (large_size, large_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    scale = large_size / 128.0
    center = 64 * scale
    
    # Circle
    circle_r = 56 * scale
    stroke = max(2, int(10 * scale))
    draw.ellipse(
        [center - circle_r, center - circle_r, center + circle_r, center + circle_r], 
        outline=ORANGE, 
        width=stroke
    )
    
    # Plus
    plus_len = 30 * scale
    draw.line([(center, center - plus_len), (center, center + plus_len)], fill=ORANGE, width=stroke)
    draw.line([(center - plus_len, center), (center + plus_len, center)], fill=ORANGE, width=stroke)
    
    # Downsample with high-quality resampling for anti-aliasing
    img = img.resize((size, size), Image.LANCZOS)
    
    return img


def main():
    sizes = [
        (128, 'icon128.png'),
        (48, 'icon48.png'),
        (16, 'icon16.png'),
    ]
    
    for size, filename in sizes:
        img = create_icon(size)
        img.save(filename, 'PNG')
        print(f'✓ Created {filename} ({size}x{size})')
    
    print('\nDone!')


if __name__ == '__main__':
    main()
