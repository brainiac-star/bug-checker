<?php

add_action('admin_menu', function () {
    add_menu_page('Bookings', 'Bookings', 'manage_options', 'cozy-bookings', 'cozy_admin_page');
});

function cozy_admin_page() {
    global $wpdb;
    $rows = $wpdb->get_results("SELECT * FROM {$wpdb->prefix}cozy_bookings ORDER BY slot DESC LIMIT 50");
    echo '<div class="wrap"><h1>Bookings</h1><table class="widefat">';
    foreach ($rows as $row) {
        echo '<tr>';
        echo '<td>' . cozy_text($row->guest) . '</td>';
        echo '<td>' . cozy_text($row->email) . '</td>';
        echo '<td>' . cozy_text($row->slot) . '</td>';
        echo '<td>' . $row->note . '</td>';
        echo '</tr>';
    }
    echo '</table></div>';
}
