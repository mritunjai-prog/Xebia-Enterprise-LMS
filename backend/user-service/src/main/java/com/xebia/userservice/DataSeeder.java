package com.xebia.userservice;

import com.xebia.userservice.model.User;
import com.xebia.userservice.service.UserService;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class DataSeeder implements CommandLineRunner {

    private final UserService userService;

    public DataSeeder(UserService userService) {
        this.userService = userService;
    }

    @Override
    public void run(String... args) {
        List<User> existing = userService.getAllUsers();
        if (existing.isEmpty()) {
            System.out.println("Seeding enterprise demo users...");
            List<User> demoUsers = List.of(
                createUser("Dr. Harish Tiwari", "harish.tiwari@xebia-academy.com", "teacher", "Software Engineering & Cloud Architecture", ""),
                createUser("Dr. Rahul Kumar",   "rahul.kumar@xebia-academy.com",   "teacher", "AI & Data Engineering",                    ""),
                createUser("Maan Singh",        "maan.singh@xebia-student.com",    "student", "Computer Science",                         ""),
                createUser("Kailash",           "kailash@xebia-student.com",       "student", "Information Technology",                   ""),
                createUser("Deva",              "deva@xebia-student.com",          "student", "Software Engineering",                     "")
            );
            UserService.BulkResult result = userService.createUsersBulk(demoUsers);
            System.out.println("Seeded " + result.getSuccessCount() + " users, " + result.getFailCount() + " failed");
        } else {
            System.out.println("Users already exist (" + existing.size() + "). Skipping seed.");
        }
    }

    private User createUser(String name, String email, String role, String department, String avatar) {
        User user = new User();
        user.setName(name);
        user.setEmail(email);
        user.setRole(role);
        user.setDepartment(department);
        user.setAvatar(avatar);
        return user;
    }
}
