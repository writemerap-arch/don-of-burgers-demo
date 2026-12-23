<?php
/** Uploaded pictures: menu photos (public) and payment screenshots (staff only). */
declare(strict_types=1);

const MENU_DIR = __DIR__ . '/../uploads/menu';
const PROOF_DIR = __DIR__ . '/../private/proofs';

/**
 * Saves an uploaded picture under a random name and returns that name.
 * It is decoded and written out again, so a file that only pretends to be a picture never lands on the server.
 */
function save_picture(?array $f, string $dir, int $maxBytes): string
{
    if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) throw new UserError('The picture didn’t arrive. Try again.');
    if ($f['size'] > $maxBytes) throw new UserError('That picture is too big.');
    $info = @getimagesize($f['tmp_name']);
    $type = $info[2] ?? 0;
    if (!in_array($type, [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) throw new UserError('Use a JPG, PNG or WebP picture.');
    if ($info[0] * $info[1] > 24_000_000) throw new UserError('That picture is too big.');
    $img = @imagecreatefromstring((string) file_get_contents($f['tmp_name']));
    if (!$img) throw new UserError('That picture couldn’t be read. Try another.');
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) throw new RuntimeException("cannot create $dir");
    $name = bin2hex(random_bytes(16));
    if ($type === IMAGETYPE_JPEG) {
        $ok = imagejpeg($img, "$dir/" . ($name .= '.jpg'), 86);
    } else {
        imagepalettetotruecolor($img);
        imagealphablending($img, false);
        imagesavealpha($img, true);
        $ok = $type === IMAGETYPE_WEBP && function_exists('imagewebp') ? imagewebp($img, "$dir/" . ($name .= '.webp'), 86) : imagepng($img, "$dir/" . ($name .= '.png'), 8);
    }
    if (!$ok) throw new RuntimeException("cannot write to $dir");
    return $name;
}

/** sends a private picture to signed-in staff */
function send_proof(string $path): never
{
    $file = PROOF_DIR . '/' . basename($path);
    if (!preg_match('/^[a-f0-9]{32}\.(jpg|png|webp)$/D', basename($path), $m) || !is_file($file)) {
        http_response_code(404);
        exit;
    }
    header('Content-Type: ' . ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'][$m[1]]);
    header('Content-Length: ' . filesize($file));
    readfile($file);
    exit;
}
