package com.xebia.lms.common.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.core.Ordered;

/**
 * Auto-wired for every servlet-based microservice that depends on common-lib:
 *  - SecurityIdentityFilter (JWT validation / gateway-verified identity)
 *  - PermissionGuard bean (service-layer role & ownership checks)
 *  - TeamClient bean (cross-service batch ownership lookups)
 *
 * JWT validation activates only when lms.jwt.secret is configured with at
 * least 32 characters (strictly from the JWT_SECRET environment variable);
 * otherwise the filter still accepts gateway-verified header context.
 */
@AutoConfiguration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@EnableConfigurationProperties(JwtProperties.class)
public class SecurityAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public PermissionGuard permissionGuard() {
        return new PermissionGuard();
    }

    @Bean
    @ConditionalOnMissingBean
    public TeamClient teamClient(@Value("${lms.services.batch-service-url:http://batch-service:8085}") String batchServiceUrl) {
        return new TeamClient(batchServiceUrl);
    }

    @Bean
    public FilterRegistrationBean<SecurityIdentityFilter> securityIdentityFilterRegistration(JwtProperties properties) {
        JwtService jwtService = null;
        String secret = properties.getSecret();
        if (secret != null && secret.length() >= 32 && !secret.startsWith("replace-with")) {
            jwtService = new JwtService(properties);
        }
        FilterRegistrationBean<SecurityIdentityFilter> registration =
                new FilterRegistrationBean<>(new SecurityIdentityFilter(jwtService));
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 10);
        return registration;
    }
}