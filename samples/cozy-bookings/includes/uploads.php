<?php

// Guests can attach a photo to their booking.
add_action('wp_ajax_nopriv_cozy_attach_photo', 'cozy_attach_photo');
add_action('wp_ajax_cozy_attach_photo', 'cozy_attach_photo');
function cozy_attach_photo() {
    $file = $_FILES['photo'] ?? null;
    if (!$file || !in_array($file['type'], ['image/jpeg', 'image/png'], true)) {
        wp_send_json_error('Only JPG and PNG photos are allowed');
    }
    $folder = wp_upload_dir()['basedir'] . '/cozy';
    wp_mkdir_p($folder);
    $name = sanitize_file_name($file['name']);
    move_uploaded_file($file['tmp_name'], "$folder/$name");
    wp_send_json_success(wp_upload_dir()['baseurl'] . "/cozy/$name");
}

// The owner can upload a logo.
add_action('wp_ajax_cozy_upload_logo', 'cozy_upload_logo');
function cozy_upload_logo() {
    cozy_require_admin();
    $result = wp_handle_upload($_FILES['logo'], [
        'test_form' => false,
        'mimes'     => ['jpg|jpeg' => 'image/jpeg', 'png' => 'image/png'],
    ]);
    isset($result['error']) ? wp_send_json_error($result['error']) : wp_send_json_success($result['url']);
}
