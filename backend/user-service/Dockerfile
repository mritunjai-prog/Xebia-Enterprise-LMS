# Stage 1: Build the application
FROM maven:3.9.6-eclipse-temurin-21 AS build
WORKDIR /app
# Copy the entire backend directory (dockerContext is set to backend/)
COPY . .
# Build common-lib + user-service (caching Maven repository across builds)
RUN --mount=type=cache,target=/root/.m2 mvn -pl common-lib,user-service -am clean install -DskipTests

# Stage 2: Create the runtime image
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/user-service/target/*.jar app.jar
ENTRYPOINT ["java","-jar","/app/app.jar"]
