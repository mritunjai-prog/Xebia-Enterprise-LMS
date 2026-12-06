package com.xebia.userservice.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
public class AuthConfiguration {
    /**
     * BCrypt with strength 10 (per the authentication redesign plan).
     * Used for: demo seeding, user creation, admin password resets and
     * voluntary password changes — credential material is never stored or
     * returned in plain text.
     */
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(10);
    }
}