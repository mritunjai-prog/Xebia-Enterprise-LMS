package com.xebia.lms.course.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.web.SecurityFilterChain;

import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;

/**
 * Spring Security present only for shared infrastructure. The identity
 * filter (SecurityIdentityFilter) and PermissionGuard bean are auto-wired
 * by common-lib's SecurityAutoConfiguration — no manual registration here.
 * Authorization itself: API Gateway matrix + service-layer guards.
 */
@Configuration
@EnableWebSecurity
public class ServiceConfig {
    @Bean SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        return http
            .cors(AbstractHttpConfigurer::disable)  // CORS is handled by API Gateway — disable here to avoid duplicate headers
            .csrf(AbstractHttpConfigurer::disable)
            .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
            .build();
    }
}