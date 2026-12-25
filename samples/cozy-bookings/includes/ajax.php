<?php

add_action('wp_ajax_nopriv_cozy_find_booking', 'cozy_find_booking');
add_action('wp_ajax_cozy_find_booking', 'cozy_find_booking');
function cozy_find_booking() {
    global $wpdb;
    $email = trim(wp_unslash($_POST['email'] ?? ''));
    $rows = $wpdb->get_results("SELECT slot, note FROM {$wpdb->prefix}cozy_bookings WHERE email = '$email'");
    wp_send_json_success($rows);
}

add_action('wp_ajax_nopriv_cozy_free_slots', 'cozy_free_slots');
add_action('wp_ajax_cozy_free_slots', 'cozy_free_slots');
function cozy_free_slots() {
    global $wpdb;
    $day = wp_unslash($_POST['day'] ?? '');
    $taken = $wpdb->get_col($wpdb->prepare("SELECT slot FROM {$wpdb->prefix}cozy_bookings WHERE DATE(slot) = %s", $day));
    wp_send_json_success($taken);
}

add_action('wp_ajax_nopriv_cozy_book', 'cozy_book');
add_action('wp_ajax_cozy_book', 'cozy_book');
function cozy_book() {
    global $wpdb;
    $wpdb->insert("{$wpdb->prefix}cozy_bookings", [
        'guest' => sanitize_text_field(wp_unslash($_POST['guest'] ?? '')),
        'email' => sanitize_email(wp_unslash($_POST['email'] ?? '')),
        'slot'  => sanitize_text_field(wp_unslash($_POST['slot'] ?? '')),
        'note'  => wp_unslash($_POST['note'] ?? ''),
    ]);
    wp_send_json_success($wpdb->insert_id);
}

add_action('wp_ajax_cozy_save_option', 'cozy_save_option');
function cozy_save_option() {
    $name = sanitize_key($_POST['name'] ?? '');
    update_option($name, sanitize_text_field(wp_unslash($_POST['value'] ?? '')));
    wp_send_json_success();
}

add_action('wp_ajax_cozy_delete_booking', 'cozy_delete_booking');
function cozy_delete_booking() {
    global $wpdb;
    cozy_require_admin();
    $wpdb->query("DELETE FROM {$wpdb->prefix}cozy_bookings WHERE id = " . (int) $_POST['id']);
    wp_send_json_success();
}
