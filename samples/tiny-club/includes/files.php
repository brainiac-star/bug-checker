<?php

// Anyone can download the club rules and the forms.
add_action('wp_ajax_nopriv_tiny_download', 'tiny_download');
add_action('wp_ajax_tiny_download', 'tiny_download');
function tiny_download() {
    $file = tiny_folder() . wp_unslash($_GET['file'] ?? 'rules.pdf');
    header('Content-Type: application/octet-stream');
    readfile($file);
    exit;
}

// Anyone can see a small version of a club picture.
add_action('wp_ajax_nopriv_tiny_picture', 'tiny_picture');
add_action('wp_ajax_tiny_picture', 'tiny_picture');
function tiny_picture() {
    $file = tiny_folder() . basename(wp_unslash($_GET['file'] ?? '')) . '.png';
    if (!is_file($file)) {
        wp_send_json_error('No such picture', 404);
    }
    header('Content-Type: image/png');
    readfile($file);
    exit;
}
